import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CENTER, knightEyes, knightHead, outlinePoints, ringFractionAt } from "@/components/board/knight";

describe("knight head", () => {
  it("has an outline that is star-shaped from CENTER, so scaled rings never cross it", () => {
    const pts = outlinePoints();
    let turned = 0;
    let prev = Math.atan2(pts[0].y - CENTER.y, pts[0].x - CENTER.x);
    for (let i = 1; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      const a = Math.atan2(p.y - CENTER.y, p.x - CENTER.x);
      let d = a - prev;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      expect(d).toBeGreaterThan(0); // always sweeping the same way round
      turned += d;
      prev = a;
    }
    expect(turned / (2 * Math.PI)).toBeCloseTo(1, 6); // exactly once around
  });

  it("is a closed, finite solid whose surface faces outward", () => {
    const geo = knightHead();
    const pos = geo.attributes.position;
    const normal = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
    }
    // Front centre points +z, back centre -z.
    expect(normal.getZ(0)).toBeGreaterThan(0.9);
    expect(normal.getZ(1)).toBeLessThan(-0.9);

    const box = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute);
    expect(box.min.y).toBeCloseTo(0.14, 2); // sinks into the collar (top at 0.17)
    expect(box.max.y).toBeGreaterThan(0.9); // ear tip
    expect(box.max.z).toBeLessThan(0.17); // no thicker than the base is wide
    expect(box.min.x).toBeGreaterThan(-0.36); // muzzle stays over its own square
  });

  it("puts the eyes on the cheeks, just proud of the surface", () => {
    expect(ringFractionAt(-0.125, 0.71)).toBeGreaterThan(0.5);
    expect(ringFractionAt(-0.125, 0.71)).toBeLessThan(1);
    const eyes = knightEyes();
    const box = new THREE.Box3().setFromBufferAttribute(eyes.attributes.position as THREE.BufferAttribute);
    expect(box.max.z).toBeGreaterThan(0.08);
    expect(box.min.z).toBeLessThan(-0.08);
  });
});
