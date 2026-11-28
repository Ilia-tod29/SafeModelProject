"use client";

import { useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { dataUrl } from "@/lib/data";
import { rings } from "@/lib/derive";
import {
  DEG,
  type GeoFile,
  drapeOutline,
  drapePolygon,
  landCanvas,
  lineSegments,
  ll,
  loadGeo,
  remap,
  smooth,
  smoothstep,
} from "./geo";
import { anchors } from "./anchors";
import {
  type MarkState,
  type StoryModel,
  chipAltitude,
  downlink,
  downlinkPoints,
  footprintCentre,
  markState,
  story,
  sweepAt,
  view,
  win,
} from "./model";

const SIGNAL = new THREE.Color("#c8f542");
const LOST = new THREE.Color("#ff5a4f");
const GHOST = new THREE.Color("#ffb547");
const FOV = 30;
const TAN = Math.tan((FOV / 2) * DEG);


/**
 * Shader material owned by us rather than declared in JSX, so the uniform objects we
 * mutate every frame are the very ones the material reads.
 */
function useShader(params: THREE.ShaderMaterialParameters): THREE.ShaderMaterial {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const mat = useMemo(() => new THREE.ShaderMaterial(params), [params.uniforms]);
  useEffect(() => () => mat.dispose(), [mat]);
  return mat;
}

// ---------------------------------------------------------------- camera

interface Key {
  t: number;
  lon: number;
  lat: number;
  alt: number;
  tilt: number;
  sx: number;
  sy: number;
}

function buildKeys(model: StoryModel): Key[] {
  const [rLon, rLat] = model.region.at;
  const chip = model.chip?.bounds_lonlat;
  const cLon = chip ? (chip[0] + chip[2]) / 2 : rLon;
  const cLat = chip ? (chip[1] + chip[3]) / 2 : rLat;
  const chipAlt = chipAltitude(model);
  const regionAlt = Math.max(chipAlt * 6, (model.region.span * DEG) / (0.42 * 2 * TAN));
  const [gLon, gLat] = footprintCentre(model.checksumScene) ?? [cLon, cLat];
  return [
    { t: 0, lon: rLon - 14, lat: rLat - 10, alt: 2.75, tilt: 0, sx: 0.235, sy: 0.02 },
    { t: 0.5, lon: rLon - 10, lat: rLat - 6, alt: 2.4, tilt: 0, sx: 0.22, sy: 0.02 },
    { t: 1.45, lon: rLon, lat: rLat - 0.3, alt: regionAlt, tilt: 24, sx: 0.17, sy: 0 },
    { t: 2.0, lon: rLon, lat: rLat - 0.3, alt: regionAlt * 0.86, tilt: 24, sx: 0.17, sy: 0 },
    { t: 2.45, lon: cLon, lat: cLat, alt: chipAlt, tilt: 0, sx: 0.19, sy: 0.01 },
    { t: 4.0, lon: cLon, lat: cLat, alt: chipAlt * 0.94, tilt: 0, sx: 0.19, sy: 0.01 },
    { t: 4.25, lon: cLon, lat: cLat, alt: chipAlt * 1.22, tilt: 26, sx: 0.19, sy: -0.02 },
    { t: 5.0, lon: cLon, lat: cLat, alt: chipAlt * 1.16, tilt: 26, sx: 0.19, sy: -0.02 },
    { t: 5.4, lon: gLon + 1.2, lat: gLat + 0.6, alt: 0.62, tilt: 44, sx: 0.2, sy: 0.08 },
    { t: 6.0, lon: gLon + 1.2, lat: gLat + 0.6, alt: 0.58, tilt: 44, sx: 0.2, sy: 0.08 },
    { t: 6.5, lon: rLon + 6, lat: rLat - 8, alt: 3.3, tilt: 0, sx: 0.27, sy: 0 },
    { t: 7.0, lon: rLon + 16, lat: rLat - 8, alt: 3.3, tilt: 0, sx: 0.27, sy: 0 },
    { t: 7.32, lon: rLon + 24, lat: rLat - 2, alt: 1.5, tilt: 0, sx: 0, sy: 0.93 },
  ];
}

function sample(keys: Key[], t: number, out: Key): Key {
  if (t <= keys[0].t) return Object.assign(out, keys[0]);
  const last = keys[keys.length - 1];
  if (t >= last.t) return Object.assign(out, last);
  let i = 0;
  while (keys[i + 1].t < t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const u = smooth(remap(t, a.t, b.t));
  out.t = t;
  // Going down, settle over the target early; going up, leave it late. Keeps the subject in frame.
  const ratio = b.alt / a.alt;
  const up = ratio < 0.5 ? 1 - (1 - u) ** 3 : ratio > 2 ? u ** 3 : u;
  out.lon = a.lon + (b.lon - a.lon) * up;
  out.lat = a.lat + (b.lat - a.lat) * up;
  out.alt = Math.exp(Math.log(a.alt) + (Math.log(b.alt) - Math.log(a.alt)) * u);
  out.tilt = a.tilt + (b.tilt - a.tilt) * u;
  out.sx = a.sx + (b.sx - a.sx) * u;
  out.sy = a.sy + (b.sy - a.sy) * u;
  return out;
}

function CameraRig({ model }: { model: StoryModel }) {
  const keys = useMemo(() => buildKeys(model), [model]);
  const { camera, size } = useThree();
  const target = useRef<Key>({ ...keys[0] });
  const cur = useRef<Key | null>(null);
  const v = useMemo(() => ({ T: new THREE.Vector3(), n: new THREE.Vector3(), N: new THREE.Vector3(), up: new THREE.Vector3() }), []);

  useFrame((state, dt) => {
    const k = sample(keys, story.t, target.current);
    // slow drift while the hero is on screen
    const drift = 1 - smoothstep(0.1, 0.9, story.t);
    const lonT = k.lon + Math.sin(state.clock.elapsedTime * 0.11) * 7 * drift;
    if (!cur.current) cur.current = { ...k, lon: lonT };
    const c = cur.current;
    const f = 1 - Math.exp(-Math.min(dt, 0.1) * 9);
    c.lon += (lonT - c.lon) * f;
    c.lat += (k.lat - c.lat) * f;
    c.alt = Math.exp(Math.log(c.alt) + (Math.log(k.alt) - Math.log(c.alt)) * f);
    c.tilt += (k.tilt - c.tilt) * f;
    c.sx += (k.sx - c.sx) * f;
    c.sy += (k.sy - c.sy) * f;

    ll(c.lon, c.lat, 1, v.T);
    v.n.copy(v.T).normalize();
    v.N.set(0, 1, 0).addScaledVector(v.n, -v.n.y).normalize();
    const ct = Math.cos(c.tilt * DEG);
    const st = Math.sin(c.tilt * DEG);
    camera.position.copy(v.T).addScaledVector(v.n, c.alt * ct).addScaledVector(v.N, -c.alt * st);
    v.up.copy(v.N).multiplyScalar(ct).addScaledVector(v.n, st);
    camera.up.copy(v.up);
    camera.lookAt(v.T);
    camera.updateMatrixWorld();

    const pc = camera as THREE.PerspectiveCamera;
    view.alt = camera.position.length() - 1;
    pc.near = Math.max(0.00002, view.alt * 0.05);
    pc.far = 90;
    // On narrow screens the text sits above the scene, so do not push the scene sideways.
    const wide = size.width >= 1024 ? 1 : 0.25;
    pc.setViewOffset(size.width, size.height, -c.sx * wide * size.width, -c.sy * size.height, size.width, size.height);
    pc.updateProjectionMatrix();
  });
  return null;
}

// ---------------------------------------------------------------- globe

const GLOBE_VERT = /* glsl */ `
varying vec3 vPos;
void main() {
  vPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GLOBE_FRAG = /* glsl */ `
uniform sampler2D uLand;
uniform sampler2D uRegion;
uniform vec4 uBbox;
uniform float uHasRegion;
uniform float uFine;
uniform vec3 uOcean;
uniform vec3 uLandCol;
uniform vec3 uGrid;
uniform vec3 uRim;
uniform float uRimK;
varying vec3 vPos;
const float PI = 3.141592653589793;

float gridLine(float deg, float stepDeg) {
  float v = deg / stepDeg;
  float d = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 1e-6);
  return 1.0 - clamp(d, 0.0, 1.0);
}

void main() {
  vec3 n = normalize(vPos);
  float lon = atan(n.x, n.z);
  float lat = asin(clamp(n.y, -1.0, 1.0));
  float lonD = degrees(lon);
  float latD = degrees(lat);
  float land = texture2D(uLand, vec2(lon / (2.0 * PI) + 0.5, lat / PI + 0.5)).r;

  vec2 ruv = vec2((lonD - uBbox.x) / (uBbox.z - uBbox.x), (latD - uBbox.y) / (uBbox.w - uBbox.y));
  vec2 e = smoothstep(vec2(0.0), vec2(0.03), ruv) * smoothstep(vec2(0.0), vec2(0.03), 1.0 - ruv);
  float inRegion = e.x * e.y * uHasRegion;
  land = mix(land, texture2D(uRegion, clamp(ruv, 0.0, 1.0)).r, inRegion);

  vec3 view = normalize(cameraPosition - vPos);
  float facing = clamp(dot(n, view), 0.0, 1.0);
  float rim = pow(1.0 - facing, 3.2);

  vec3 col = mix(uOcean, uLandCol, land);
  float coarse = max(gridLine(lonD, 10.0), gridLine(latD, 10.0)) * (1.0 - smoothstep(75.0, 85.0, abs(latD)));
  float fine = max(gridLine(lonD, 1.0), gridLine(latD, 1.0));
  float finest = max(gridLine(lonD, 0.1), gridLine(latD, 0.1));
  col += uGrid * (coarse * 0.075 + fine * 0.05 * uFine + finest * 0.035 * smoothstep(0.75, 1.0, uFine));
  col += uRim * rim * 0.55 * uRimK;
  col *= 0.72 + 0.28 * facing;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const ATMO_FRAG = /* glsl */ `
uniform vec3 uRim;
uniform float uPower;
varying vec3 vN;
varying vec3 vV;
void main() {
  float a = pow(clamp(dot(normalize(vN), normalize(vV)) * -1.0, 0.0, 1.0), 2.4) * uPower;
  gl_FragColor = vec4(uRim * a, a);
  #include <colorspace_fragment>
}`;
const ATMO_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vN = normalize(position);
  vV = normalize(cameraPosition - position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

function useGeo() {
  const [geo, setGeo] = useState<{ world: GeoFile; region: GeoFile } | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all([loadGeo("world"), loadGeo("region")]).then(
      ([world, region]) => alive && setGeo({ world, region }),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  return geo;
}

function Lines({ positions, color, opacity }: { positions: Float32Array; color: string; opacity: number }) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return g;
  }, [positions]);
  useEffect(() => () => geom.dispose(), [geom]);
  return (
    <lineSegments geometry={geom} frustumCulled={false} renderOrder={2}>
      <lineBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </lineSegments>
  );
}

function Globe() {
  const geo = useGeo();

  const black = useMemo(() => {
    const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  }, []);

  const tex = useMemo(() => {
    if (!geo) return null;
    const mk = (c: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(c);
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.wrapS = THREE.RepeatWrapping;
      return t;
    };
    const b = geo.region.bbox!;
    const rw = 2048;
    const rh = Math.round((rw * (b[3] - b[1])) / (b[2] - b[0]));
    return { land: mk(landCanvas(geo.world.land, 4096, 2048)), region: mk(landCanvas(geo.region.land, rw, rh, b)), bbox: b };
  }, [geo]);

  const lines = useMemo(() => {
    if (!geo) return null;
    const b = geo.region.bbox!;
    return {
      coast: lineSegments(geo.world.land, 1.0006, b),
      borders: lineSegments(geo.world.borders, 1.0006, b),
      rCoast: lineSegments(geo.region.coast ?? [], 1.0003),
      rBorders: lineSegments(geo.region.borders, 1.0003),
    };
  }, [geo]);

  const uniforms = useMemo(
    () => ({
      uLand: { value: black as THREE.Texture },
      uRegion: { value: black as THREE.Texture },
      uBbox: { value: new THREE.Vector4(0, 0, 1, 1) },
      uHasRegion: { value: 0 },
      uFine: { value: 0 },
      uOcean: { value: new THREE.Color("#06090c") },
      uLandCol: { value: new THREE.Color("#141c20") },
      uGrid: { value: new THREE.Color("#bfe6dc") },
      uRim: { value: new THREE.Color("#7fd6c2") },
      uRimK: { value: 1 },
    }),
    [black],
  );
  const atmoUniforms = useMemo(() => ({ uRim: { value: new THREE.Color("#8fe3cf") }, uPower: { value: 0.9 } }), []);

  const globeMat = useShader({ vertexShader: GLOBE_VERT, fragmentShader: GLOBE_FRAG, uniforms });
  const atmoMat = useShader({
    vertexShader: ATMO_VERT,
    fragmentShader: ATMO_FRAG,
    uniforms: atmoUniforms,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  useEffect(() => {
    if (!tex) return;
    uniforms.uLand.value = tex.land;
    uniforms.uRegion.value = tex.region;
    uniforms.uBbox.value.set(tex.bbox[0], tex.bbox[1], tex.bbox[2], tex.bbox[3]);
    uniforms.uHasRegion.value = 1;
    return () => {
      tex.land.dispose();
      tex.region.dispose();
    };
  }, [tex, uniforms]);

  useFrame(() => {
    // 1° graticule appears on the way down, 0.1° only near the surface
    uniforms.uFine.value = 1 - smoothstep(Math.log(0.004), Math.log(0.9), Math.log(Math.max(view.alt, 1e-5)));
    uniforms.uRimK.value = 0.3 + 0.7 * smoothstep(0.5, 2.2, view.alt);
    atmoUniforms.uPower.value = 0.25 + 0.75 * smoothstep(0.2, 1.4, view.alt);
  });

  return (
    <group>
      <mesh renderOrder={0}>
        <sphereGeometry args={[1, 192, 96]} />
        <primitive object={globeMat} attach="material" />
      </mesh>
      <mesh scale={1.16} renderOrder={1}>
        <sphereGeometry args={[1, 64, 32]} />
        <primitive object={atmoMat} attach="material" />
      </mesh>
      {lines && (
        <group>
          <Lines positions={lines.coast} color="#a9cfc6" opacity={0.5} />
          <Lines positions={lines.borders} color="#a9cfc6" opacity={0.13} />
          <Lines positions={lines.rCoast} color="#a9cfc6" opacity={0.6} />
          <Lines positions={lines.rBorders} color="#a9cfc6" opacity={0.16} />
        </group>
      )}
    </group>
  );
}

function Stars() {
  const geom = useMemo(() => {
    const n = 900;
    const pos = new Float32Array(n * 3);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      pos.set([s * Math.cos(a) * 60, u * 60, s * Math.sin(a) * 60], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  return (
    <points geometry={geom} frustumCulled={false}>
      <pointsMaterial color="#cfe4dd" size={1.4} sizeAttenuation={false} transparent opacity={0.38} depthWrite={false} />
    </points>
  );
}

// ---------------------------------------------------------------- swaths

const SWATH_VERT = /* glsl */ `
attribute float aOrder;
varying float vOrder;
void main() {
  vOrder = aOrder;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SWATH_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uReveal;
uniform float uTime;
uniform float uBase;
uniform float uDim;
varying float vOrder;
void main() {
  float since = uReveal - vOrder;
  float on = smoothstep(0.0, 0.03, since);
  float flash = exp(-max(since, 0.0) * 9.0);
  float wave = exp(-fract(uTime * 0.045 - vOrder) * 11.0) * smoothstep(1.0, 1.2, uReveal);
  float a = on * (uBase + flash * 0.55 + wave * 0.3) * uDim;
  gl_FragColor = vec4(uColor * a, a);
  #include <colorspace_fragment>
}`;

function Swaths({ model }: { model: StoryModel }) {
  const built = useMemo(() => {
    const feats = [...(model.data.swaths?.features ?? [])].sort(
      (a, b) => Date.parse(a.properties.acquired_at) - Date.parse(b.properties.acquired_at),
    );
    const fill: number[] = [];
    const fillOrder: number[] = [];
    const edge: number[] = [];
    const edgeOrder: number[] = [];
    feats.forEach((f, i) => {
      const order = feats.length > 1 ? i / (feats.length - 1) : 0;
      for (const ring of rings(f.geometry)) {
        const tri = drapePolygon(ring, 1.0022, 2);
        fill.push(...tri);
        for (let k = 0; k < tri.length / 3; k++) fillOrder.push(order);
        const ol = drapeOutline(ring, 1.0024, 6);
        edge.push(...ol);
        for (let k = 0; k < ol.length / 3; k++) edgeOrder.push(order);
      }
    });
    const mk = (pos: number[], ord: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("aOrder", new THREE.Float32BufferAttribute(ord, 1));
      return g;
    };
    return { fill: mk(fill, fillOrder), edge: mk(edge, edgeOrder) };
  }, [model]);

  const mkUniforms = (base: number) => ({
    uColor: { value: SIGNAL.clone() },
    uReveal: { value: -0.1 },
    uTime: { value: 0 },
    uBase: { value: base },
    uDim: { value: 1 },
  });
  const uFill = useMemo(() => mkUniforms(0.17), []);
  const uEdge = useMemo(() => mkUniforms(0.85), []);

  useFrame((state) => {
    const time = state.clock.elapsedTime;
    const reveal = remap(time, 0.9, 5.4) * 1.25;
    const dim = 0.3 + 0.7 * smoothstep(0.25, 1.6, view.alt);
    for (const u of [uFill, uEdge]) {
      u.uReveal.value = reveal;
      u.uTime.value = time;
      u.uDim.value = dim;
    }
  });

  const common = { vertexShader: SWATH_VERT, fragmentShader: SWATH_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const fillMat = useShader({ ...common, uniforms: uFill, side: THREE.DoubleSide });
  const edgeMat = useShader({ ...common, uniforms: uEdge });
  return (
    <group>
      <mesh geometry={built.fill} frustumCulled={false} renderOrder={3}>
        <primitive object={fillMat} attach="material" />
      </mesh>
      <lineSegments geometry={built.edge} frustumCulled={false} renderOrder={3}>
        <primitive object={edgeMat} attach="material" />
      </lineSegments>
    </group>
  );
}

function Pins({ model }: { model: StoryModel }) {
  const outline = useMemo(() => {
    const pos: number[] = [];
    for (const p of model.pins) {
      for (const ring of rings(p.scene.footprint)) pos.push(...drapeOutline(ring, 1.0012, 10));
      for (const c of p.scene.chips) {
        const [w, s, e, n] = c.bounds_lonlat;
        pos.push(...drapeOutline([[w, s], [e, s], [e, n], [w, n]], 1.0013, 2));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }, [model]);
  const mat = useRef<THREE.LineBasicMaterial>(null);
  useFrame(() => {
    if (mat.current) mat.current.opacity = 0.75 * Math.max(win(story.t, 1.05, 1.4, 2.25, 2.5), win(story.t, 5.1, 5.4, 6.1, 6.4) * 0.8);
  });
  return (
    <group>
      <lineSegments geometry={outline} frustumCulled={false} renderOrder={4}>
        <lineBasicMaterial ref={mat} color="#c8f542" transparent opacity={0} depthWrite={false} />
      </lineSegments>
    </group>
  );
}

// ---------------------------------------------------------------- chip

const CHIP_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const CHIP_FRAG = /* glsl */ `
uniform sampler2D tClean;
uniform sampler2D tAfter;
uniform sampler2D tDiff;
uniform sampler2D tA;
uniform sampler2D tB;
uniform vec3 uColor;
uniform float uSweep;
uniform float uReset;
uniform float uMixA;
uniform float uMixB;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec3 clean = texture2D(tClean, vUv).rgb;
  vec3 after = texture2D(tAfter, vUv).rgb;
  float d = texture2D(tDiff, vUv).r;
  float dist = uSweep - vUv.x;
  float behind = smoothstep(0.0, 0.004, dist);
  float live = 1.0 - uReset;
  vec3 col = mix(clean, after, behind * live);
  // the perturbation itself, amplified so it can be seen at all
  float trail = behind * exp(-dist * 4.5);
  col += uColor * d * (trail * 5.5 + behind * 0.1) * live;
  float front = exp(-abs(dist) * 260.0) + 0.25 * exp(-abs(dist) * 40.0) * behind;
  col += uColor * front * 1.1 * live * step(-0.04, uSweep) * (1.0 - smoothstep(1.0, 1.04, uSweep));
  col = mix(col, texture2D(tA, vUv).rgb, uMixA);
  col = mix(col, texture2D(tB, vUv).rgb, uMixB);
  col *= 1.18;
  vec2 q = abs(vUv - 0.5) * 2.0;
  col *= 1.0 - 0.22 * smoothstep(0.7, 1.0, max(q.x, q.y));
  gl_FragColor = vec4(col, uOpacity);
  #include <colorspace_fragment>
}`;

const MARK_VERT = /* glsl */ `
attribute vec2 aQ;
attribute vec2 aState;
attribute float aKind;
varying vec2 vQ;
varying vec2 vState;
varying float vKind;
void main() {
  vQ = aQ;
  vState = aState;
  vKind = aKind;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const MARK_FRAG = /* glsl */ `
uniform vec3 uSignal;
uniform vec3 uLost;
uniform vec3 uGhost;
uniform float uOpacity;
varying vec2 vQ;
varying vec2 vState;
varying float vKind;
float band(float v, float c, float w) {
  float aa = fwidth(v) * 1.2;
  return smoothstep(c - w - aa, c - w, v) * (1.0 - smoothstep(c + w, c + w + aa, v));
}
void main() {
  vec2 a = abs(vQ);
  float appear = vState.x;
  float vanish = vState.y;
  float box = band(max(a.x, a.y), 0.74, 0.055);
  float corners = box * step(0.36, min(a.x, a.y));
  vec3 col;
  float alpha;
  if (vKind > 0.5) {
    // new false detection: diamond
    alpha = band(a.x + a.y, 0.92, 0.06) * appear;
    col = uGhost;
  } else {
    float blink = step(0.5, fract(vanish * 4.5));
    float dying = step(0.001, vanish) * (1.0 - step(0.72, vanish));
    float gone = smoothstep(0.72, 1.0, vanish);
    float cross = band(abs(a.x - a.y), 0.0, 0.05) * (1.0 - step(0.38, max(a.x, a.y)));
    float dashed = box * step(0.5, fract((vQ.x + vQ.y) * 3.0 + 0.25));
    float alive = corners * (1.0 - step(0.001, vanish));
    alpha = appear * (alive + dying * blink * corners * 1.0 + gone * (cross + dashed) * 0.8);
    col = mix(uSignal, uLost, step(0.001, vanish));
    // flash when it first appears
    col += uSignal * (1.0 - smoothstep(0.0, 1.0, appear)) * 0.6;
  }
  alpha *= uOpacity;
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`;

function ChipStage({ model }: { model: StoryModel }) {
  const chip = model.chip!;
  const run = model.run!;
  const [w, s, e, n] = chip.bounds_lonlat;
  const R = 1.0004;

  const urls = useMemo(() => {
    const clean = dataUrl(run.images.clean ?? chip.quicklook);
    const pick = (rel: string | undefined) => (rel ? dataUrl(rel) : clean);
    return [clean, pick(run.images.after), pick(run.images.diff), pick(model.stress[0]?.images.after), pick(model.stress[1]?.images.after)];
  }, [run, chip, model]);
  const textures = useTexture(urls);
  useEffect(() => {
    for (const t of textures) {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      t.needsUpdate = true;
    }
  }, [textures]);

  const corners = useMemo(
    () => ({ nw: ll(w, n, R), ne: ll(e, n, R), sw: ll(w, s, R), se: ll(e, s, R) }),
    [w, s, e, n],
  );
  const at = useMemo(() => {
    const top = new THREE.Vector3();
    const bot = new THREE.Vector3();
    return (u: number, v: number, out: THREE.Vector3) => {
      top.lerpVectors(corners.nw, corners.ne, u);
      bot.lerpVectors(corners.sw, corners.se, u);
      return out.lerpVectors(top, bot, v);
    };
  }, [corners]);

  const plane = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const { nw, ne, sw, se } = corners;
    g.setAttribute("position", new THREE.Float32BufferAttribute([...nw, ...sw, ...ne, ...ne, ...sw, ...se], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0], 2));
    return g;
  }, [corners]);

  const frame = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pts: number[] = [];
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const seg = (u0: number, v0: number, u1: number, v1: number) => {
      at(u0, v0, p);
      at(u1, v1, q);
      pts.push(p.x, p.y, p.z, q.x, q.y, q.z);
    };
    const k = 0.06;
    const o = -0.012;
    const O = 1.012;
    seg(o, o, o + k, o); seg(o, o, o, o + k);
    seg(O, o, O - k, o); seg(O, o, O, o + k);
    seg(o, O, o + k, O); seg(o, O, o, O - k);
    seg(O, O, O - k, O); seg(O, O, O, O - k);
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [at]);

  const marks = model.marks;
  const markGeom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos: number[] = [];
    const q: number[] = [];
    const kind: number[] = [];
    const idx: number[] = [];
    const v = new THREE.Vector3();
    const hs = 0.03;
    const aspect = model.chipW / model.chipH;
    marks.forEach((m, i) => {
      const quad: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [qx, qy] of quad) {
        at(m.u + qx * hs, m.v + qy * hs * aspect, v);
        pos.push(v.x, v.y, v.z);
        q.push(qx, qy);
        kind.push(m.isNew ? 1 : 0);
      }
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aQ", new THREE.Float32BufferAttribute(q, 2));
    g.setAttribute("aKind", new THREE.Float32BufferAttribute(kind, 1));
    const st = new THREE.Float32BufferAttribute(new Float32Array(marks.length * 8), 2);
    st.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aState", st);
    g.setIndex(idx);
    return g;
  }, [marks, at, model.chipW, model.chipH]);

  const chipUniforms = useMemo(
    () => ({
      tClean: { value: textures[0] },
      tAfter: { value: textures[1] },
      tDiff: { value: textures[2] },
      tA: { value: textures[3] },
      tB: { value: textures[4] },
      uColor: { value: SIGNAL.clone() },
      uSweep: { value: -1 },
      uReset: { value: 0 },
      uMixA: { value: 0 },
      uMixB: { value: 0 },
      uOpacity: { value: 0 },
    }),
    [textures],
  );
  const markUniforms = useMemo(
    () => ({ uSignal: { value: SIGNAL.clone() }, uLost: { value: LOST.clone() }, uGhost: { value: GHOST.clone() }, uOpacity: { value: 0 } }),
    [],
  );
  const overlay = { transparent: true, depthTest: false, depthWrite: false } as const;
  const chipMat = useShader({ vertexShader: CHIP_VERT, fragmentShader: CHIP_FRAG, uniforms: chipUniforms, ...overlay, side: THREE.DoubleSide });
  const markMat = useShader({ vertexShader: MARK_VERT, fragmentShader: MARK_FRAG, uniforms: markUniforms, ...overlay, side: THREE.DoubleSide });
  const frameMat = useRef<THREE.LineBasicMaterial>(null);
  const chipAlt = useMemo(() => chipAltitude(model), [model]);
  const st = useMemo<MarkState>(() => ({ appear: 0, vanish: 0 }), []);
  const hasA = model.stress[0]?.chip_id === run.chip_id;
  const hasB = model.stress[1]?.chip_id === run.chip_id;

  useFrame(() => {
    // the chip exists only near the surface
    const o = 1 - smoothstep(Math.log(chipAlt * 2.2), Math.log(chipAlt * 9), Math.log(Math.max(view.alt, 1e-6)));
    view.chip = o;
    const p4 = story.p[4];
    chipUniforms.uOpacity.value = o;
    chipUniforms.uSweep.value = story.t < 3 ? -1 : sweepAt(story.p[3]);
    chipUniforms.uReset.value = smoothstep(0.02, 0.1, p4);
    chipUniforms.uMixA.value = hasA ? win(p4, 0.14, 0.22, 0.5, 0.58) : 0;
    chipUniforms.uMixB.value = hasB ? smoothstep(0.52, 0.6, p4) : 0;
    markUniforms.uOpacity.value = o;
    if (frameMat.current) frameMat.current.opacity = o * 0.9;

    const attr = markGeom.getAttribute("aState") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < marks.length; i++) {
      markState(marks[i], st);
      for (let k = 0; k < 4; k++) {
        arr[(i * 4 + k) * 2] = st.appear;
        arr[(i * 4 + k) * 2 + 1] = st.vanish;
      }
    }
    attr.needsUpdate = true;
  });

  return (
    <group>
      <mesh geometry={plane} renderOrder={10} frustumCulled={false}>
        <primitive object={chipMat} attach="material" />
      </mesh>
      <lineSegments geometry={frame} renderOrder={11} frustumCulled={false}>
        <lineBasicMaterial ref={frameMat} color="#e9eeeb" {...overlay} opacity={0} />
      </lineSegments>
      <mesh geometry={markGeom} renderOrder={12} frustumCulled={false}>
        <primitive object={markMat} attach="material" />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------- downlink (defence beat)

const LINK_VERT = /* glsl */ `
attribute float aU;
varying float vU;
void main() {
  vU = aU;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const LINK_FRAG = /* glsl */ `
uniform vec3 uSignal;
uniform vec3 uLost;
uniform float uHead;
uniform float uTamper;
uniform float uOpacity;
varying float vU;
void main() {
  float lit = step(vU, uHead);
  float bad = step(0.5, vU) * uTamper;
  vec3 col = mix(uSignal, uLost, bad);
  float dash = step(0.5, fract(vU * 40.0));
  float a = (lit * 0.85 + (1.0 - lit) * 0.16 * dash) * uOpacity;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;

function Downlink({ model }: { model: StoryModel }) {
  const ck = model.report?.defense?.checksum;
  const tamper = ck?.tamper_detected === true;
  const { g, sat } = useMemo(() => downlinkPoints(model), [model]);
  const { S, G, geom } = useMemo(() => {
    const S = ll(sat[0], sat[1], 1.11);
    const G = ll(g[0], g[1], 1.0015);
    const n = 48;
    const pos: number[] = [];
    const u: number[] = [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      a.lerpVectors(S, G, i / n);
      b.lerpVectors(S, G, (i + 1) / n);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      u.push(i / n, (i + 1) / n);
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geom.setAttribute("aU", new THREE.Float32BufferAttribute(u, 1));
    return { S, G, geom };
  }, [sat, g]);
  const uniforms = useMemo(
    () => ({ uSignal: { value: SIGNAL.clone() }, uLost: { value: LOST.clone() }, uHead: { value: 0 }, uTamper: { value: tamper ? 1 : 0 }, uOpacity: { value: 0 } }),
    [tamper],
  );
  const linkMat = useShader({ vertexShader: LINK_VERT, fragmentShader: LINK_FRAG, uniforms, transparent: true, depthWrite: false });
  const packet = useRef<THREE.Mesh>(null);
  const packetMat = useRef<THREE.MeshBasicMaterial>(null);
  const { head, vis } = downlink;
  useFrame(({ camera }) => {
    const h = head();
    const o = vis();
    uniforms.uHead.value = h;
    uniforms.uOpacity.value = o;
    if (packet.current && packetMat.current) {
      packet.current.position.lerpVectors(S, G, h);
      packet.current.quaternion.copy(camera.quaternion);
      packet.current.scale.setScalar(view.alt * 0.012);
      packetMat.current.opacity = o * (h > 0 && h < 1 ? 1 : 0);
      packetMat.current.color.copy(tamper && h > 0.5 ? LOST : SIGNAL);
    }
  });

  return (
    <group>
      <lineSegments geometry={geom} frustumCulled={false} renderOrder={14}>
        <primitive object={linkMat} attach="material" />
      </lineSegments>
      <mesh ref={packet} renderOrder={15}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial ref={packetMat} transparent depthTest={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------- DOM labels

/** Places every registered DOM label (see SceneLabels) over its point on the globe. */
function Projector() {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    for (const a of anchors) {
      const alpha = a.alpha(a.el);
      // hidden if faded out, or behind the horizon
      const front = a.pos.lengthSq() > 1.04 || a.pos.dot(camera.position) > 0.995;
      v.copy(a.pos).project(camera);
      if (alpha < 0.01 || !front || v.z > 1 || Math.abs(v.x) > 1.5 || Math.abs(v.y) > 1.5) {
        if (a.shown) {
          a.el.style.visibility = "hidden";
          a.shown = false;
        }
        continue;
      }
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;
      a.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      a.el.style.opacity = alpha.toFixed(3);
      if (!a.shown) {
        a.el.style.visibility = "visible";
        a.shown = true;
      }
    }
  });
  return null;
}

// ---------------------------------------------------------------- root

function Ready({ onReady }: { onReady: () => void }) {
  const done = useRef(false);
  useFrame(() => {
    if (!done.current) {
      done.current = true;
      onReady();
    }
  });
  return null;
}

export default function Scene3D({ model, onReady }: { model: StoryModel; onReady: () => void }) {
  return (
    <Canvas
      flat
      dpr={[1, 2]}
      camera={{ fov: FOV, near: 0.01, far: 90, position: [0, 0, 4] }}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      onCreated={({ gl }) => gl.setClearColor("#05070a")}
    >
      <CameraRig model={model} />
      <Stars />
      <Globe />
      <Swaths model={model} />
      <Pins model={model} />
      {model.chip && model.run && (
        <Suspense fallback={null}>
          <ChipStage model={model} />
        </Suspense>
      )}
      <Downlink model={model} />
      <Projector />
      <Ready onReady={onReady} />
    </Canvas>
  );
}
