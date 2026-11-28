# Derived from https://github.com/allenai/rslearn (Apache License 2.0, Copyright 2025 Allen
# Institute for AI; see ./LICENSE): rslearn/models/swin.py, simple_time_series.py, fpn.py and
# faster_rcnn.py, as configured by
# https://github.com/allenai/rslearn_projects data/sentinel1_vessels/config.yaml (Apache-2.0).
#
# Changes by the SMP team (2026-11): the four rslearn components are collapsed into one plain
# torch module without the rslearn ModelContext / RasterImage / Lightning plumbing, keeping
# only the options that config uses (Swin-v2-B, output layers [1,3,5,7], two images each in
# its own group, FPN 256, Faster R-CNN with anchors 32/64/128/256 and 2 classes). Sub-module
# names mirror the checkpoint so the published weights load with `strict=True` after the
# prefix remapping in `CKPT_PREFIXES`.
import collections

import torch
import torchvision
from torchvision.models.detection.anchor_utils import AnchorGenerator
from torchvision.models.detection.faster_rcnn import FastRCNNPredictor, TwoMLPHead
from torchvision.models.detection.image_list import ImageList
from torchvision.models.detection.roi_heads import RoIHeads
from torchvision.models.detection.rpn import RegionProposalNetwork, RPNHead

# checkpoint key prefix -> attribute of S1VesselModel
CKPT_PREFIXES = [
    ("model.encoder.0.encoder.model.", "swin."),
    ("model.encoder.1.fpn.", "fpn."),
    ("model.decoders.detect.0.rpn.", "rpn."),
    ("model.decoders.detect.0.roi_heads.", "roi_heads."),
]

OUTPUT_LAYERS = [1, 3, 5, 7]


class S1VesselModel(torch.nn.Module):
    def __init__(self, image_channels: int = 2, num_images: int = 2, num_classes: int = 2,
                 fpn_channels: int = 256, anchor_sizes=((32,), (64,), (128,), (256,)),
                 box_score_thresh: float = 0.05):
        super().__init__()
        self.image_channels = image_channels
        self.num_images = num_images

        # rslearn.models.swin.Swin(arch="swin_v2_b", input_channels=2)
        self.swin = torchvision.models.swin_v2_b()
        self.swin.features[0][0] = torch.nn.Conv2d(
            image_channels, self.swin.features[0][0].out_channels, kernel_size=(4, 4), stride=(4, 4))

        # rslearn.models.fpn.Fpn(in_channels=[256, 512, 1024, 2048], out_channels=256)
        depths = [128, 256, 512, 1024]
        self.fpn = torchvision.ops.FeaturePyramidNetwork(
            in_channels_list=[d * num_images for d in depths], out_channels=fpn_channels)

        # rslearn.models.faster_rcnn.FasterRCNN
        featmap_names = [f"feat{i}" for i in range(len(anchor_sizes))]
        anchor_generator = AnchorGenerator(tuple(anchor_sizes), ((0.5, 1.0, 2.0),) * len(anchor_sizes))
        rpn_head = RPNHead(fpn_channels, anchor_generator.num_anchors_per_location()[0])
        self.rpn = RegionProposalNetwork(
            anchor_generator, rpn_head, 0.7, 0.3, 256, 0.5,
            dict(training=2000, testing=2000), dict(training=2000, testing=2000), 0.7)
        box_roi_pool = torchvision.ops.MultiScaleRoIAlign(featmap_names=featmap_names, output_size=7,
                                                          sampling_ratio=2)
        box_head = TwoMLPHead(fpn_channels * box_roi_pool.output_size[0] ** 2, 1024)
        box_predictor = FastRCNNPredictor(1024, num_classes)
        self.roi_heads = RoIHeads(box_roi_pool, box_head, box_predictor, 0.5, 0.5, 512, 0.25, None,
                                  box_score_thresh, 0.5, 100)

    def encode(self, images: torch.Tensor):
        """`images`: [B, num_images*image_channels, H, W], normalised. Each image goes through
        the shared Swin; per scale the features of the images are concatenated (SimpleTimeSeries
        with groups [[0],[1]]), then the FPN."""
        b, _, h, w = images.shape
        x = images.reshape(b * self.num_images, self.image_channels, h, w)
        layer_features = []
        for layer in self.swin.features:
            x = layer(x)
            layer_features.append(x.permute(0, 3, 1, 2))
        feats = collections.OrderedDict()
        for i, idx in enumerate(OUTPUT_LAYERS):
            f = layer_features[idx]
            feats[f"feat{i}"] = f.reshape(b, self.num_images * f.shape[1], f.shape[2], f.shape[3])
        return self.fpn(feats)

    def forward(self, images: torch.Tensor, targets=None):
        """Returns (detections, losses). Losses only when rpn / roi_heads are in training mode."""
        feats = self.encode(images)
        sizes = [(images.shape[2], images.shape[3])] * images.shape[0]
        image_list = ImageList(images, sizes)
        proposals, proposal_losses = self.rpn(image_list, feats, targets)
        detections, detector_losses = self.roi_heads(feats, proposals, sizes, targets)
        losses = {}
        losses.update(proposal_losses)
        losses.update(detector_losses)
        return detections, losses


def remap_state_dict(state: dict) -> dict:
    out = {}
    for k, v in state.items():
        for src, dst in CKPT_PREFIXES:
            if k.startswith(src):
                out[dst + k[len(src):]] = v
                break
    return out
