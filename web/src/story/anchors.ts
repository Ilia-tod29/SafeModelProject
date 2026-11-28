import type * as THREE from "three";

/** A DOM element that follows a point in the 3D scene. Registered by SceneLabels, moved by the scene's Projector. */
export interface Anchor {
  pos: THREE.Vector3;
  el: HTMLElement;
  /** Opacity for this frame; may also restyle the element. */
  alpha: (el: HTMLElement) => number;
  shown: boolean;
}

export const anchors = new Set<Anchor>();
