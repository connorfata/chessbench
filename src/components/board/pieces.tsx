"use client";

import { useMemo } from "react";
import * as THREE from "three";

// Half-profiles (radius, height) in square units, turned on a lathe. Same shapes
// as the Paper design render.
type Profile = Array<[number, number]>;

const arc = (cy: number, r: number, a0: number, a1: number, n = 10): Profile =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [Math.max(0, r * Math.cos(a)), cy + r * Math.sin(a)] as [number, number];
  });

const PROFILES: Record<"p" | "r" | "b" | "q" | "k", Profile> = {
  p: [[0.29, 0], [0.29, 0.05], [0.24, 0.08], [0.19, 0.1], [0.12, 0.27], [0.17, 0.3], [0.17, 0.32], [0.1, 0.35], ...arc(0.45, 0.12, -55, 90)],
  r: [[0.31, 0], [0.31, 0.06], [0.26, 0.09], [0.21, 0.12], [0.17, 0.48], [0.23, 0.52], [0.23, 0.68], [0.16, 0.68], [0.16, 0.62], [0, 0.62]],
  b: [[0.3, 0], [0.3, 0.06], [0.24, 0.09], [0.18, 0.12], [0.11, 0.4], [0.18, 0.43], [0.18, 0.45], [0.1, 0.48], [0.15, 0.55], [0.155, 0.63], [0.12, 0.71], [0.06, 0.78], [0.035, 0.8], ...arc(0.84, 0.045, -50, 90, 6)],
  q: [[0.33, 0], [0.33, 0.06], [0.27, 0.1], [0.2, 0.13], [0.12, 0.52], [0.2, 0.56], [0.2, 0.58], [0.12, 0.62], [0.15, 0.7], [0.23, 0.85], [0.17, 0.86], [0.11, 0.89], [0.05, 0.92], ...arc(0.96, 0.05, -50, 90, 6)],
  k: [[0.33, 0], [0.33, 0.06], [0.27, 0.1], [0.2, 0.13], [0.13, 0.56], [0.21, 0.6], [0.21, 0.62], [0.13, 0.66], [0.19, 0.84], [0.12, 0.88], [0.05, 0.9], [0, 0.9]],
};

// Sculpted Staunton knight pedestal with classic collar ring.
const KNIGHT_BASE: Profile = [
  [0.31, 0],
  [0.31, 0.06],
  [0.26, 0.09],
  [0.22, 0.12],
  [0.24, 0.145],
  [0.21, 0.17],
  [0, 0.17],
];

const lathe = (profile: Profile) =>
  new THREE.LatheGeometry([new THREE.Vector2(0, 0), ...profile.map(([r, h]) => new THREE.Vector2(r, h))], 40);

// Smoothly curved Staunton knight head silhouette (facing -x) with deep rounded bevels.
function knightHead() {
  const shape = new THREE.Shape();
  shape.moveTo(0.18, 0.15);
  // Sweeping arched back & mane
  shape.bezierCurveTo(0.24, 0.30, 0.26, 0.50, 0.16, 0.68);
  shape.bezierCurveTo(0.11, 0.76, 0.04, 0.81, -0.01, 0.87);
  // Pointed Staunton ear & crown
  shape.quadraticCurveTo(-0.04, 0.89, -0.06, 0.80);
  // Brow & bridge of nose
  shape.bezierCurveTo(-0.12, 0.77, -0.19, 0.71, -0.27, 0.62);
  // Sculpted muzzle & nostril curve
  shape.bezierCurveTo(-0.33, 0.56, -0.34, 0.49, -0.27, 0.47);
  // Jawline & tucked throat
  shape.bezierCurveTo(-0.20, 0.46, -0.13, 0.48, -0.08, 0.43);
  shape.bezierCurveTo(-0.14, 0.35, -0.19, 0.25, -0.19, 0.15);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.12,
    curveSegments: 24,
    bevelEnabled: true,
    bevelSize: 0.06,
    bevelThickness: 0.075,
    bevelSegments: 8,
  });
  geo.translate(0, 0, -0.06);
  geo.computeVertexNormals();
  return geo;
}

export function usePieceGeometries() {
  return useMemo(
    () => ({
      p: lathe(PROFILES.p),
      r: lathe(PROFILES.r),
      b: lathe(PROFILES.b),
      q: lathe(PROFILES.q),
      k: lathe(PROFILES.k),
      nBase: lathe(KNIGHT_BASE),
      nHead: knightHead(),
      crossV: new THREE.BoxGeometry(0.05, 0.2, 0.05),
      crossH: new THREE.BoxGeometry(0.16, 0.05, 0.05),
    }),
    []
  );
}

export type PieceGeometries = ReturnType<typeof usePieceGeometries>;

export function usePieceMaterials() {
  return useMemo(
    () => ({
      w: new THREE.MeshStandardMaterial({ color: "#EDE4D3", roughness: 0.5, metalness: 0 }),
      b: new THREE.MeshStandardMaterial({ color: "#1A1A1F", roughness: 0.32, metalness: 0.12 }),
    }),
    []
  );
}

export function PieceMesh({
  type,
  color,
  geos,
  mats,
}: {
  type: string;
  color: "w" | "b";
  geos: PieceGeometries;
  mats: ReturnType<typeof usePieceMaterials>;
}) {
  const mat = mats[color];
  if (type === "n") {
    return (
      // The head is a side profile: keep it broadside to the camera (White faces left, Black right).
      <group rotation={[0, color === "w" ? 0 : Math.PI, 0]}>
        <mesh geometry={geos.nBase} material={mat} castShadow receiveShadow />
        <mesh geometry={geos.nHead} material={mat} castShadow receiveShadow />
      </group>
    );
  }
  const geo = geos[type as "p" | "r" | "b" | "q" | "k"];
  return (
    <group>
      <mesh geometry={geo} material={mat} castShadow receiveShadow />
      {type === "k" && (
        <>
          <mesh geometry={geos.crossV} material={mat} position={[0, 0.99, 0]} castShadow />
          <mesh geometry={geos.crossH} material={mat} position={[0, 1.02, 0]} castShadow />
        </>
      )}
    </group>
  );
}
