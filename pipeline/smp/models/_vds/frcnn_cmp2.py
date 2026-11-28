# Vendored from https://github.com/allenai/vessel-detection-sentinels
#   src/models/frcnn_cmp2.py and src/models/frcnn.py (NoopTransform)
#   commit 60b003d059937a9fcddbf6e1c9b64c00c33c0279, Apache License 2.0 (see ./LICENSE).
#   Copyright the Allen Institute for AI.
#
# Changes by the SMP team (2026-11):
#   - kept only what the published Sentinel-1 checkpoint `frcnn_cmp2/3dff445` needs: the
#     "simple" encoder, MyBackbone, NoopTransform and FasterRCNNModel; the ResNet and Swin
#     encoder variants were removed (they download ImageNet weights at construction);
#   - FasterRCNNModel takes explicit arguments instead of the upstream `info` dict;
#   - `num_classes` is passed in explicitly. Upstream computes it as
#     `len(info["Data"]["categories"])` where the value is the JSON *string* '["vessel"]'
#     (10 characters), so the published head has 11 outputs; only index 1 ("vessel",
#     upstream label 0 + 1) was ever a training target;
#   - `forward` is split into `features_and_heads` so the caller controls whether the RPN and
#     RoI heads compute their training losses, without putting BatchNorm into training mode.
# The layer structure and parameter names are unchanged, so the upstream state dict loads
# with `strict=True`.
from collections import OrderedDict

import torch
import torchvision
from torchvision.models.detection.faster_rcnn import FasterRCNN, FastRCNNPredictor
from torchvision.ops.feature_pyramid_network import FeaturePyramidNetwork, LastLevelMaxPool


class NoopTransform(torch.nn.Module):
    """Batches images (padding to a multiple of 32) without resizing or normalising."""

    def __init__(self):
        super().__init__()
        self.transform = torchvision.models.detection.transform.GeneralizedRCNNTransform(
            min_size=800, max_size=800, image_mean=[], image_std=[])

    def forward(self, images, targets):
        image_sizes = [(image.shape[1], image.shape[2]) for image in images]
        images = self.transform.batch_images(images, size_divisible=32)
        image_list = torchvision.models.detection.image_list.ImageList(images, image_sizes)
        return image_list, targets

    def postprocess(self, detections, image_sizes, orig_sizes):
        return detections


class SimpleBackbone(torch.nn.Module):
    def __init__(self, num_channels):
        super().__init__()

        def down_layer(in_channels, out_channels):
            return torch.nn.Sequential(
                torch.nn.Conv2d(in_channels, out_channels, 4, stride=2, padding=1),
                torch.nn.ReLU(inplace=True),
                torch.nn.Conv2d(out_channels, out_channels, 3, padding=1),
                torch.nn.BatchNorm2d(out_channels, eps=1e-3, momentum=0.03),
                torch.nn.ReLU(inplace=True),
            )

        self.down1 = down_layer(num_channels, 32)  # -> 400x400
        self.down2 = down_layer(32, 64)  # -> 200x200
        self.down3 = down_layer(64, 128)  # -> 100x100
        self.down4 = down_layer(128, 256)  # -> 50x50
        self.down5 = down_layer(256, 512)  # -> 25x25
        self.features = torch.nn.Sequential(
            torch.nn.Conv2d(512, 512, 3, padding=1),
            torch.nn.ReLU(inplace=True),
            torch.nn.Conv2d(512, 512, 3, padding=1),
            torch.nn.ReLU(inplace=True),
            torch.nn.Conv2d(512, 512, 3, padding=1),
        )

    def forward(self, x):
        down1 = self.down1(x)
        down2 = self.down2(down1)
        down3 = self.down3(down2)
        down4 = self.down4(down3)
        down5 = self.down5(down4)
        features = self.features(down5)
        return {"0": down2, "1": down3, "2": down4, "3": features}


class MyBackbone(torch.nn.Module):
    """Shared encoder applied to the current image and to each historical overlap
    (`group_channels` channels each); overlap features are aggregated and concatenated
    to the current-image features. With no overlap channels the history half is zeros."""

    def __init__(self, aggregate_op="sum", group_channels=3):
        super().__init__()
        self.aggregate_op = aggregate_op
        self.group_channels = group_channels
        self.backbone = SimpleBackbone(self.group_channels)
        encoder_channels = [128, 256, 512, 1024]
        self.out_channels = 256
        self.fpn = FeaturePyramidNetwork(
            in_channels_list=encoder_channels, out_channels=self.out_channels,
            extra_blocks=LastLevelMaxPool())

    def forward(self, x):
        base_im_features = self.backbone(x[:, 0: self.group_channels, :, :])

        overlap_dict = {}
        for i in range(self.group_channels, x.shape[1], self.group_channels):
            overlap_features = self.backbone(x[:, i: i + self.group_channels, :, :])
            for k, v in overlap_features.items():
                if k not in overlap_dict:
                    overlap_dict[k] = v
                elif self.aggregate_op == "sum":
                    overlap_dict[k] = overlap_dict[k] + v
                elif self.aggregate_op == "max":
                    overlap_dict[k] = torch.maximum(overlap_dict[k], v)
                else:
                    raise Exception("Unknown aggregate op: {}".format(self.aggregate_op))
        out_dict = {}
        if len(overlap_dict.keys()) == len(base_im_features.keys()):
            for k, v in base_im_features.items():
                out_dict[k] = torch.cat([base_im_features[k], overlap_dict[k]], dim=1)
        else:
            for k, v in base_im_features.items():
                blank_history = torch.zeros(
                    size=base_im_features[k].shape, dtype=base_im_features[k].dtype,
                    device=base_im_features[k].device)
                out_dict[k] = torch.cat([base_im_features[k], blank_history], dim=1)

        return self.fpn(out_dict)


class FasterRCNNModel(torch.nn.Module):
    def __init__(self, num_classes, image_size=800, aggregate_op="sum", group_channels=2):
        super().__init__()
        # Upstream: "We have max 86 points per 800x800 chip", limits scale with the image area.
        scale = image_size * image_size // 800 // 800
        self.backbone = MyBackbone(aggregate_op=aggregate_op, group_channels=group_channels)
        self.faster_rcnn = FasterRCNN(
            self.backbone,
            num_classes + 1,
            min_size=image_size,
            max_size=image_size,
            box_detections_per_img=max(100, 100 * scale),
            rpn_pre_nms_top_n_train=max(2000, 2000 * scale),
            rpn_post_nms_top_n_train=max(2000, 2000 * scale),
            rpn_pre_nms_top_n_test=max(1000, 1000 * scale),
            rpn_post_nms_top_n_test=max(1000, 1000 * scale),
        )
        in_features = self.faster_rcnn.roi_heads.box_predictor.cls_score.in_features
        self.faster_rcnn.roi_heads.box_predictor = FastRCNNPredictor(in_features, num_classes + 1)
        self.faster_rcnn.transform = NoopTransform()

    def features_and_heads(self, images, targets=None):
        """`images`: list of [C,H,W] tensors in [0,1]. `targets`: torchvision-style dicts
        whose labels are already offset by +1 (0 is background), or None.

        Returns (detections, losses dict). Losses are only produced when the RPN / RoI
        heads have `.training` set; detections only when they have not."""
        images, targets = self.faster_rcnn.transform(images, targets)
        features = self.faster_rcnn.backbone(images.tensors)
        if isinstance(features, torch.Tensor):
            features = OrderedDict([("0", features)])
        proposals, proposal_losses = self.faster_rcnn.rpn(images, features, targets)
        detections, detector_losses = self.faster_rcnn.roi_heads(
            features, proposals, images.image_sizes, targets)
        losses = {}
        losses.update(proposal_losses)
        losses.update(detector_losses)
        return detections, losses
