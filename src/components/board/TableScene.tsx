"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import type { AppliedMoveDetail, CapturedPieces } from "@/lib/types";
import { planPieces, parseBoard, type PieceKey } from "./reconcile";

/**
 * The board as a product shot: Poly Haven's marble set on a walnut table under one
 * warm studio key, soft shadows, ambient occlusion and a touch of depth of field.
 * Plain three.js (not r3f): the scene is driven imperatively and only re-renders
 * when something changes, because the post chain is expensive.
 */

export interface Reserve {
  /** Pixels on the right covered by the panel (desktop). */
  right: number;
  /** Pixels at the bottom covered by the sheet (narrow screens). */
  bottom: number;
}

interface Props {
  fen: string;
  lastMove: AppliedMoveDetail | null;
  /** Destination squares of the moves the side to move is weighing. */
  candidates: string[];
  captured: CapturedPieces;
  reserve: Reserve;
  onReady?: () => void;
}

const SQ = 0.0579; // one square, metres
const TOP = 0.0174; // board surface height
const PIECE_TURN = Math.PI; // the asset's sides face each other once turned
const CYAN = new THREE.Color(0x5fe3f0);
// Camera direction for the agreed top-down hero angle, from the look point.
const VIEW_DIR = new THREE.Vector3(0, 0.62, 0.76).normalize();
const LOOK = new THREE.Vector3(0, 0, 0.02);
const FOV = 30;

const square = (sq: string) => {
  const f = sq.charCodeAt(0) - 97;
  const r = Number(sq[1]);
  return new THREE.Vector3(-0.2026 + f * SQ, TOP, 0.2026 - (r - 1) * SQ);
};

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

interface Tween {
  obj: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  lift: number;
  start: number;
  duration: number;
  /** Hidden when the mover arrives (a captured piece). */
  victim?: THREE.Object3D;
}

interface World {
  setPosition(fen: string, lastMove: AppliedMoveDetail | null): void;
  setHighlights(lastMove: AppliedMoveDetail | null, candidates: string[]): void;
  setCaptured(captured: CapturedPieces): void;
  setReserve(reserve: Reserve): void;
  dispose(): void;
}

async function createWorld(host: HTMLDivElement): Promise<World | null> {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0705);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 20);

  const [hdr, gltf] = await Promise.all([
    new RGBELoader().loadAsync("/assets/studio_1k.hdr"),
    new GLTFLoader().loadAsync("/assets/chess_set/chess_set.gltf"),
  ]);
  if (!host.isConnected) {
    renderer.dispose();
    return null;
  }

  // Light: a photographed studio for reflections, one soft warm key for shape and shadow.
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(hdr).texture;
  scene.environmentIntensity = 0.42;
  scene.environmentRotation = new THREE.Euler(0, 1.1, 0);
  hdr.dispose();

  const key = new THREE.SpotLight(0xffe6c7, 38, 4, 0.55, 0.85, 2);
  key.position.set(-0.55, 1.25, 0.55);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.radius = 9;
  key.shadow.blurSamples = 24;
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.002;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 3;
  const rim = new THREE.SpotLight(0xffcf9a, 10, 4, 0.7, 1, 2);
  rim.position.set(0.6, 0.55, -0.9);
  rim.target.position.set(0, 0.05, 0);
  scene.add(key, key.target, rim, rim.target);

  // Table: walnut, falling off into darkness like a product shot.
  const tl = new THREE.TextureLoader();
  const tex = (f: string, srgb = false) => {
    const t = tl.load(`/assets/table/${f}.jpg`, () => invalidate());
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2.2, 2.2);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const table = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 3),
    new THREE.MeshStandardMaterial({
      map: tex("Diffuse", true),
      normalMap: tex("nor_gl"),
      roughnessMap: tex("Rough"),
      roughness: 0.9,
      color: 0x6e5a4c,
    })
  );
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  const vignette = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 3),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader:
        "varying vec2 vUv; void main(){ float d=distance(vUv,vec2(.5)); gl_FragColor=vec4(0.,0.,0.,smoothstep(.05,.2,d)*.94); }",
    })
  );
  vignette.rotation.x = -Math.PI / 2;
  vignette.position.y = 0.0005;
  scene.add(table, vignette);

  // The set: keep the board, pull the 32 pieces out as templates.
  const root = gltf.scene;
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  const templates = new Map<PieceKey, THREE.Object3D[]>();
  for (const child of [...root.children]) {
    const m = child.name.match(/^piece_(\w+)_(white|black)/);
    if (!m) continue;
    const type = ({ pawn: "p", rook: "r", knight: "n", bishop: "b", queen: "q", king: "k" } as const)[
      m[1] as "pawn" | "rook" | "knight" | "bishop" | "queen" | "king"
    ];
    const k = `${m[2] === "white" ? "w" : "b"}${type}` as PieceKey;
    templates.set(k, [...(templates.get(k) ?? []), child]);
    root.remove(child);
  }
  scene.add(root);

  const spare = new Map<PieceKey, THREE.Object3D[]>(
    [...templates].map(([k, list]) => [k, [...list]])
  );
  const makePiece = (k: PieceKey) => {
    const pool = spare.get(k) ?? [];
    const obj = pool.pop() ?? templates.get(k)![0].clone();
    obj.rotation.y = PIECE_TURN;
    obj.visible = true;
    return obj;
  };
  const releasePiece = (k: PieceKey, obj: THREE.Object3D) => {
    obj.removeFromParent();
    spare.set(k, [...(spare.get(k) ?? []), obj]);
  };

  // Highlights: an HDR-bright fill (so AgX doesn't wash it to white) plus a thin inlay ring.
  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.6, "rgba(255,255,255,.55)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const ringGeo = (() => {
    const outer = SQ * 0.47;
    const inner = SQ * 0.44;
    const shape = new THREE.Shape();
    shape.moveTo(-outer, -outer);
    shape.lineTo(outer, -outer);
    shape.lineTo(outer, outer);
    shape.lineTo(-outer, outer);
    shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-inner, -inner);
    hole.lineTo(-inner, inner);
    hole.lineTo(inner, inner);
    hole.lineTo(inner, -inner);
    hole.closePath();
    shape.holes.push(hole);
    return new THREE.ShapeGeometry(shape);
  })();
  const fillGeo = new THREE.PlaneGeometry(SQ * 0.94, SQ * 0.94);
  const flat = (mesh: THREE.Mesh, sq: string, lift: number) => {
    const p = square(sq);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(p.x, TOP + lift, p.z);
    return mesh;
  };
  const overlay = (color: THREE.Color, opacity: number, offset: number, map?: THREE.Texture) =>
    new THREE.MeshBasicMaterial({
      color,
      map,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: offset,
    });
  const highlights = new THREE.Group();
  scene.add(highlights);

  // Post: ambient occlusion for contact, a whisper of depth of field, SMAA.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, 1, 1);
  gtao.updateGtaoMaterial({ radius: 0.03, distanceExponent: 1.4, thickness: 0.6, scale: 1.2 });
  gtao.blendIntensity = 0.9;
  composer.addPass(gtao);
  const bokeh = new BokehPass(scene, camera, { focus: 1, aperture: 0.004, maxblur: 0.006 });
  composer.addPass(bokeh);
  composer.addPass(new OutputPass());
  composer.addPass(new SMAAPass());

  // ---- render on demand
  let frame = 0;
  let disposed = false;
  const tweens: Tween[] = [];
  function invalidate() {
    if (!frame && !disposed) frame = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    frame = 0;
    for (let i = tweens.length - 1; i >= 0; i--) {
      const t = tweens[i];
      const k = Math.min(1, (now - t.start) / t.duration);
      const e = easeInOut(k);
      t.obj.position.lerpVectors(t.from, t.to, e);
      t.obj.position.y = t.from.y + Math.sin(Math.PI * k) * t.lift;
      if (t.victim && k > 0.72) t.victim.visible = false;
      if (k >= 1) {
        t.obj.position.copy(t.to);
        tweens.splice(i, 1);
      }
    }
    composer.render();
    if (tweens.length) invalidate();
  }

  let reserve: Reserve = { right: 0, bottom: 0 };
  const layout = () => {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    gtao.setSize(w, h);
    camera.aspect = w / h;
    // Fit the board (plus captured pieces beside it) into the area the panel leaves
    // free, and centre it there with a view offset.
    const rw = Math.max(1, w - reserve.right);
    const rh = Math.max(1, h - reserve.bottom);
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const dist = Math.max(0.6 / rh, 0.74 / rw) * (h / (2 * t));
    camera.position.copy(LOOK).addScaledVector(VIEW_DIR, dist);
    camera.lookAt(LOOK);
    camera.setViewOffset(w, h, reserve.right / 2, reserve.bottom / 2, w, h);
    camera.updateProjectionMatrix();
    (bokeh.uniforms as Record<string, THREE.IUniform>).focus.value = dist;
    invalidate();
  };
  const ro = new ResizeObserver(layout);
  ro.observe(host);

  // ---- pieces on squares
  const onBoard = new Map<string, { key: PieceKey; obj: THREE.Object3D }>();

  const setPosition = (fen: string, lastMove: AppliedMoveDetail | null) => {
    const target = parseBoard(fen);
    const current = new Map([...onBoard].map(([sq, p]) => [sq, p.key]));
    const plan = planPieces(current, target, lastMove ? { from: lastMove.from, to: lastMove.to } : null);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animate = !still && plan.moves.length > 0 && plan.moves.length <= 2 && onBoard.size > 0;
    const now = performance.now();
    const next = new Map<string, { key: PieceKey; obj: THREE.Object3D }>();

    for (const sq of plan.stay) next.set(sq, onBoard.get(sq)!);
    for (const { from, to } of plan.moves) {
      const piece = onBoard.get(from)!;
      next.set(to, piece);
      const dest = square(to);
      if (animate) {
        const victim = plan.removed.includes(to) ? onBoard.get(to)?.obj : undefined;
        tweens.push({
          obj: piece.obj,
          from: piece.obj.position.clone(),
          to: dest,
          lift: piece.key[1] === "n" ? 0.035 : 0.012,
          start: now,
          duration: piece.key[1] === "n" ? 620 : 520,
          victim,
        });
      } else {
        piece.obj.position.copy(dest);
      }
    }
    for (const sq of plan.removed) {
      const gone = onBoard.get(sq)!;
      // A victim stays visible until the capturing piece lands on it.
      const delay = animate && plan.moves.some((m) => m.to === sq) ? 700 : 0;
      setTimeout(() => {
        if ([...next.values()].includes(gone)) return;
        releasePiece(gone.key, gone.obj);
        invalidate();
      }, delay);
    }
    for (const { square: sq, key: k } of plan.added) {
      const obj = makePiece(k);
      obj.position.copy(square(sq));
      root.add(obj);
      next.set(sq, { key: k, obj });
    }
    onBoard.clear();
    for (const [sq, p] of next) onBoard.set(sq, p);
    invalidate();
  };

  const setHighlights = (lastMove: AppliedMoveDetail | null, candidates: string[]) => {
    for (const child of [...highlights.children]) {
      child.removeFromParent();
      ((child as THREE.Mesh).material as THREE.Material).dispose();
    }
    if (lastMove) {
      const ends = [lastMove.from, lastMove.to];
      ends.forEach((sq, i) => {
        const dest = i === 1;
        highlights.add(flat(new THREE.Mesh(fillGeo, overlay(CYAN.clone().multiplyScalar(1.35), dest ? 0.5 : 0.3, -2, glowTex)), sq, 0.0008));
        highlights.add(flat(new THREE.Mesh(ringGeo, overlay(CYAN.clone().multiplyScalar(1.6), dest ? 0.95 : 0.55, -3)), sq, 0.001));
      });
    }
    for (const sq of new Set(candidates)) {
      highlights.add(flat(new THREE.Mesh(ringGeo, overlay(new THREE.Color(0xf4efe7).multiplyScalar(1.4), 0.55, -3)), sq, 0.0012));
    }
    invalidate();
  };

  // Captured pieces stand in neat rows on the table to the left of the board:
  // Black's losses toward Black's side, White's toward White's.
  const tray = new THREE.Group();
  root.add(tray);
  const ORDER = "qrbnp";
  const setCaptured = (captured: CapturedPieces) => {
    for (const child of [...tray.children]) child.removeFromParent();
    const lay = (color: "w" | "b", list: string[]) => {
      const sorted = [...list].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
      sorted.forEach((type, i) => {
        const tpl = templates.get(`${color}${type}` as PieceKey)?.[0];
        if (!tpl) return;
        const obj = tpl.clone();
        obj.rotation.y = PIECE_TURN;
        const col = i % 2;
        const row = Math.floor(i / 2);
        const z = color === "w" ? 0.2 - row * 0.044 : -0.2 + row * 0.044;
        obj.position.set(-0.305 - col * 0.042, 0, z);
        tray.add(obj);
      });
    };
    lay("w", captured.white);
    lay("b", captured.black);
    invalidate();
  };

  return {
    setPosition,
    setHighlights,
    setCaptured,
    setReserve(r) {
      reserve = r;
      layout();
    },
    dispose() {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      ro.disconnect();
      composer.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

export default function TableScene({ fen, lastMove, candidates, captured, reserve, onReady }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const latest = useRef({ fen, lastMove, candidates, captured, reserve, onReady });
  latest.current = { fen, lastMove, candidates, captured, reserve, onReady };

  useEffect(() => {
    let cancelled = false;
    let made: World | null = null;
    void createWorld(host.current!).then((w) => {
      if (!w) return;
      if (cancelled) {
        w.dispose();
        return;
      }
      made = w;
      world.current = w;
      const s = latest.current;
      w.setReserve(s.reserve);
      w.setPosition(s.fen, null);
      w.setHighlights(s.lastMove, s.candidates);
      w.setCaptured(s.captured);
      // Let the first frame land before fading the canvas in.
      requestAnimationFrame(() => requestAnimationFrame(() => s.onReady?.()));
    });
    return () => {
      cancelled = true;
      made?.dispose();
      world.current = null;
    };
  }, []);

  useEffect(() => {
    world.current?.setPosition(fen, lastMove);
  }, [fen, lastMove]);

  const candidateKey = candidates.join(",");
  useEffect(() => {
    world.current?.setHighlights(lastMove, candidates);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastMove, candidateKey]);

  const capturedKey = `${captured.white.join("")}/${captured.black.join("")}`;
  useEffect(() => {
    world.current?.setCaptured(captured);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capturedKey]);

  useEffect(() => {
    world.current?.setReserve(reserve);
  }, [reserve.right, reserve.bottom]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={host} className="scene" />;
}
