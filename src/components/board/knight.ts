import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/*
 * Staunton knight, in square units (a square is 1 wide), sitting on a lathe-turned
 * base whose collar top is y = 0.17.
 *
 * The head is a side silhouette facing -x, "inflated" into a solid: rings of the
 * outline scaled toward CENTER form the two cheeks, and each ring is pushed out in
 * z by a superellipse, so the cheeks stay broad and flat-ish while every edge rolls
 * smoothly over to the other side. That keeps edges round even in tight spots (ear
 * notch, mouth) where an extrude bevel folds over itself and renders jagged. It
 * needs the outline to be star-shaped from CENTER, which the test checks.
 */

const V = (x: number, y: number) => new THREE.Vector2(x, y);

/** Point inside the head that sees the whole outline (star-shaped from here). */
export const CENTER = V(0, 0.56);

/** Half the head's depth at the neck, before tapering. */
const HALF_THICK = 0.13;

/** Edge roundness: higher = flatter cheeks with a tighter roll at the edge. */
const ROUNDNESS = 3.2;

const RINGS = 28;
const OUTLINE_POINTS = 220;

const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Depth multiplier: full at the neck, ~0.6 at the muzzle and ear, a touch fuller at the chest. */
export function headTaper(x: number, y: number) {
  const toMuzzle = 1 - 0.4 * smoothstep((-x - 0.02) / 0.32);
  const toEar = 1 - 0.42 * smoothstep((y - 0.74) / 0.18);
  const chest = 1 + 0.06 * smoothstep((0.4 - y) / 0.2);
  return toMuzzle * toEar * chest;
}

/**
 * Each splineThru run is smooth; the joins between runs are the deliberate hard
 * points (ear tip, brow, chin, throat).
 */
export function knightSilhouette() {
  const s = new THREE.Shape();
  s.moveTo(0.2, 0.14);
  // Back of the neck rising into the mane, up to the ear tip
  s.splineThru([V(0.235, 0.26), V(0.236, 0.4), V(0.205, 0.54), V(0.145, 0.66), V(0.085, 0.75), V(0.05, 0.85), V(0.03, 0.925)]);
  // Front of the ear, the notch, then brow and the long bridge of the nose
  s.splineThru([V(-0.005, 0.87), V(-0.035, 0.815), V(-0.09, 0.792), V(-0.17, 0.738), V(-0.245, 0.668), V(-0.3, 0.6)]);
  // Rounded nose, a small mouth notch, chin
  s.splineThru([V(-0.336, 0.556), V(-0.347, 0.522), V(-0.318, 0.503), V(-0.332, 0.484), V(-0.292, 0.465)]);
  // Jaw sweeping back to the throat
  s.splineThru([V(-0.225, 0.462), V(-0.155, 0.478), V(-0.092, 0.47)]);
  // Throat into the chest and down into the collar
  s.splineThru([V(-0.1, 0.42), V(-0.142, 0.348), V(-0.19, 0.268), V(-0.215, 0.2), V(-0.2, 0.14)]);
  s.closePath();
  return s;
}

/** Outline sampled evenly, counter-clockwise, without the repeated closing point. */
export function outlinePoints(n = OUTLINE_POINTS) {
  const pts = knightSilhouette().getSpacedPoints(n);
  if (pts.length > 1 && pts[0].distanceTo(pts[pts.length - 1]) < 1e-9) pts.pop();
  return pts;
}

/** Cheek height at fraction rho (0 centre .. 1 outline): flat across, rolling to 0 at the edge. */
const bulge = (rho: number) => Math.pow(Math.max(0, 1 - Math.pow(rho, ROUNDNESS)), 1 / ROUNDNESS);

/** z of the cheek surface at a point given as CENTER + rho * (outline - CENTER). */
function cheekZ(x: number, y: number, rho: number) {
  return HALF_THICK * headTaper(x, y) * bulge(rho);
}

export function knightHead() {
  const outline = outlinePoints();
  const n = outline.length;
  // Rings crowd toward the edge, where the surface turns fastest.
  const rhos = Array.from({ length: RINGS }, (_, k) => Math.sin(((k + 1) / RINGS) * (Math.PI / 2)));

  const positions: number[] = [];
  const index: number[] = [];

  // 0: front centre, 1: back centre
  for (const side of [1, -1]) {
    positions.push(CENTER.x, CENTER.y, side * HALF_THICK * headTaper(CENTER.x, CENTER.y));
  }
  // Front rings 0..RINGS-2, then the shared outline ring, then back rings 0..RINGS-2.
  const ringStart = (side: 1 | -1, k: number) =>
    k === RINGS - 1 ? 2 + (RINGS - 1) * n : side === 1 ? 2 + k * n : 2 + RINGS * n + k * n;

  const pushRing = (k: number, side: 1 | -1) => {
    const rho = rhos[k];
    for (const p of outline) {
      const x = CENTER.x + (p.x - CENTER.x) * rho;
      const y = CENTER.y + (p.y - CENTER.y) * rho;
      positions.push(x, y, k === RINGS - 1 ? 0 : side * cheekZ(x, y, rho));
    }
  };
  for (let k = 0; k < RINGS - 1; k++) pushRing(k, 1);
  pushRing(RINGS - 1, 1); // the outline itself, z = 0, shared by both cheeks
  for (let k = 0; k < RINGS - 1; k++) pushRing(k, -1);

  for (const side of [1, -1] as const) {
    const centre = side === 1 ? 0 : 1;
    const tri = (a: number, b: number, c: number) => (side === 1 ? index.push(a, b, c) : index.push(a, c, b));
    const first = ringStart(side, 0);
    for (let i = 0; i < n; i++) tri(centre, first + i, first + ((i + 1) % n));
    for (let k = 0; k < RINGS - 1; k++) {
      const a = ringStart(side, k);
      const b = ringStart(side, k + 1);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        tri(a + i, b + i, b + j);
        tri(a + i, b + j, a + j);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** A raised crest down the back of the neck: the carved mane. */
export function knightMane() {
  const path: Array<[number, number]> = [
    [0.226, 0.24], [0.229, 0.36], [0.205, 0.49], [0.16, 0.61], [0.105, 0.7], [0.07, 0.775],
  ];
  const curve = new THREE.CatmullRomCurve3(path.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const tube = new THREE.TubeGeometry(curve, 48, 0.024, 10, false);
  tube.scale(1, 1, 0.8); // a blade-like ridge rather than a round pipe
  return tube;
}

/** Eyes sit just proud of each cheek. */
export function knightEyes() {
  const ex = -0.125;
  const ey = 0.71;
  // The cheek point (ex, ey) lies on the ring through it: find that ring's rho.
  const rho = ringFractionAt(ex, ey);
  const z = cheekZ(ex, ey, rho) - 0.01;
  const eye = new THREE.SphereGeometry(0.021, 16, 12);
  eye.scale(1.3, 1, 0.55);
  const both = mergeGeometries([eye.clone().translate(ex, ey, z), eye.clone().translate(ex, ey, -z)]);
  eye.dispose();
  return both ?? eye;
}

/** rho of point (x, y): its distance from CENTER over the outline's distance in that direction. */
export function ringFractionAt(x: number, y: number) {
  const angle = Math.atan2(y - CENTER.y, x - CENTER.x);
  let best = outlinePoints()[0];
  let bestDiff = Infinity;
  for (const p of outlinePoints()) {
    let d = Math.abs(Math.atan2(p.y - CENTER.y, p.x - CENTER.x) - angle);
    if (d > Math.PI) d = 2 * Math.PI - d;
    if (d < bestDiff) {
      bestDiff = d;
      best = p;
    }
  }
  return Math.hypot(x - CENTER.x, y - CENTER.y) / Math.hypot(best.x - CENTER.x, best.y - CENTER.y);
}
