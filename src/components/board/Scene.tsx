"use client";

import { Text } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { AppliedMoveDetail, CapturedPieces } from "@/lib/types";
import { PieceMesh, usePieceGeometries, usePieceMaterials } from "./pieces";

const TOP = 0.3; // board surface height
const CYAN = "#5FE3F0";

/** a1 is near-left from White's side; the camera sits on White's side (+z). */
function squareToXZ(square: string): [number, number] {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  return [file - 3.5, 4.5 - rank];
}

function piecesFromFen(fen: string) {
  const out: Array<{ square: string; type: string; color: "w" | "b" }> = [];
  fen.split(" ")[0].split("/").forEach((row, i) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      out.push({
        square: `${String.fromCharCode(97 + file)}${8 - i}`,
        type: ch.toLowerCase(),
        color: ch === ch.toUpperCase() ? "w" : "b",
      });
      file += 1;
    }
  });
  return out;
}

function useWoodTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 1024;
    const g = c.getContext("2d")!;
    const grad = g.createLinearGradient(0, 0, 0, 1024);
    grad.addColorStop(0, "#2B1D12");
    grad.addColorStop(1, "#22170E");
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 1024);
    // Deterministic grain so every load looks the same.
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let y = -10; y < 1040; y += 4 + rand() * 9) {
      const amp = 1.5 + rand() * 5;
      const freq = 0.002 + rand() * 0.004;
      const phase = rand() * 6.28;
      const light = rand() < 0.45;
      g.strokeStyle = light ? `rgba(200,154,106,${0.03 + rand() * 0.05})` : `rgba(0,0,0,${0.1 + rand() * 0.14})`;
      g.lineWidth = 0.6 + rand() * 1.8;
      g.beginPath();
      for (let x = 0; x <= 1024; x += 16) {
        const yy = y + amp * Math.sin(x * freq + phase);
        if (x === 0) g.moveTo(x, yy);
        else g.lineTo(x, yy);
      }
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.anisotropy = 8;
    return tex;
  }, []);
}

function useCheckerTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 1024;
    const g = c.getContext("2d")!;
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        g.fillStyle = (r + f) % 2 === 0 ? "#E4D9C3" : "#3D4147";
        g.fillRect(f * 128, r * 128, 128, 128);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }, []);
}

/** Pull the camera back on narrow screens so the whole board stays in view. */
function CameraRig() {
  const { camera, size } = useThree();
  useEffect(() => {
    const aspect = size.width / size.height;
    const back = aspect < 1.2 ? 1 + (1.2 - aspect) * 1.1 : 1;
    camera.position.set(0, 9.8 * back, 10.8 * back);
    camera.lookAt(0, 0, 0.35);
  }, [camera, size]);
  return null;
}

function Table() {
  const wood = useWoodTexture();
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[60, 60]} />
      <meshStandardMaterial map={wood} roughness={0.85} />
    </mesh>
  );
}

function Board() {
  const checker = useCheckerTexture();
  return (
    <group>
      <mesh position={[0, TOP / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[9.3, TOP, 9.3]} />
        <meshStandardMaterial color="#5A3D25" roughness={0.6} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, TOP + 0.001, 0]} receiveShadow>
        <planeGeometry args={[8, 8]} />
        <meshStandardMaterial map={checker} roughness={0.75} />
      </mesh>
      {"abcdefgh".split("").map((f, i) => (
        <Text
          key={f}
          font="/fonts/jetbrains-mono-600.woff"
          fontSize={0.15}
          color="#24170D"
          rotation={[-Math.PI / 2, 0, 0]}
          position={[i - 3.5, TOP + 0.002, 4.32]}
        >
          {f.toUpperCase()}
        </Text>
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <Text
          key={i}
          font="/fonts/jetbrains-mono-600.woff"
          fontSize={0.15}
          color="#24170D"
          rotation={[-Math.PI / 2, 0, 0]}
          position={[-4.32, TOP + 0.002, 3.5 - i]}
        >
          {String(i + 1)}
        </Text>
      ))}
    </group>
  );
}

function Highlights({ path }: { path: string[] }) {
  return (
    <>
      {path.map((sq, i) => {
        const [x, z] = squareToXZ(sq);
        const dest = i === path.length - 1;
        return (
          <mesh key={sq} rotation={[-Math.PI / 2, 0, 0]} position={[x, TOP + 0.004, z]}>
            <planeGeometry args={[0.98, 0.98]} />
            <meshBasicMaterial color={CYAN} transparent opacity={dest ? 0.42 : i === 0 ? 0.26 : 0.14} toneMapped={false} />
          </mesh>
        );
      })}
    </>
  );
}

/** The piece that just moved glides from its origin with a small hop. */
function Gliding({ from, to, children, hop }: { from: string; to: string; hop: number; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const started = useRef<number | null>(null);
  const [fx, fz] = squareToXZ(from);
  const [tx, tz] = squareToXZ(to);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    if (started.current === null) started.current = clock.elapsedTime;
    const t = Math.min(1, (clock.elapsedTime - started.current) / 0.42);
    const e = 1 - Math.pow(1 - t, 3);
    ref.current.position.set(fx + (tx - fx) * e, TOP + Math.sin(Math.PI * t) * hop, fz + (tz - fz) * e);
  });
  return (
    <group ref={ref} position={[fx, TOP, fz]}>
      {children}
    </group>
  );
}

function Pieces({ fen, lastMove, captured }: { fen: string; lastMove: AppliedMoveDetail | null; captured: CapturedPieces }) {
  const geos = usePieceGeometries();
  const mats = usePieceMaterials();
  const pieces = piecesFromFen(fen);

  return (
    <group scale={[1, 1, 1]}>
      {pieces.map((p) => {
        const mesh = <PieceMesh type={p.type} color={p.color} geos={geos} mats={mats} />;
        if (lastMove && p.square === lastMove.to) {
          return (
            <Gliding key={`${fen}-${p.square}`} from={lastMove.from} to={lastMove.to} hop={p.type === "n" ? 0.55 : 0.25}>
              {mesh}
            </Gliding>
          );
        }
        const [x, z] = squareToXZ(p.square);
        return (
          <group key={`${p.square}-${p.color}${p.type}`} position={[x, TOP, z]}>
            {mesh}
          </group>
        );
      })}
      {/* Captured pieces rest on the table: White's losses on the left, Black's on the right. */}
      {captured.white.map((t, i) => (
        <group key={`cw${i}`} position={[-5.4 - Math.floor(i / 8) * 0.7, 0, -2.8 + (i % 8) * 0.75]} scale={0.85}>
          <PieceMesh type={t} color="w" geos={geos} mats={mats} />
        </group>
      ))}
      {captured.black.map((t, i) => (
        <group key={`cb${i}`} position={[5.4 + Math.floor(i / 8) * 0.7, 0, 2.8 - (i % 8) * 0.75]} scale={0.85}>
          <PieceMesh type={t} color="b" geos={geos} mats={mats} />
        </group>
      ))}
    </group>
  );
}

export default function Scene({
  fen,
  lastMove,
  captured,
}: {
  fen: string;
  lastMove: AppliedMoveDetail | null;
  captured: CapturedPieces;
}) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ fov: 42, near: 0.1, far: 200, position: [0, 9.8, 10.8] }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ position: "fixed", inset: 0 }}
    >
      <color attach="background" args={["#120C07"]} />
      <fog attach="fog" args={["#120C07", 26, 60]} />
      <CameraRig />
      <ambientLight intensity={0.35} color="#FFE8CC" />
      <hemisphereLight args={["#FFF1DC", "#20140A", 0.45]} />
      <directionalLight
        position={[-5, 12, 7]}
        intensity={2.1}
        color="#FFF4E4"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-bias={-0.0004}
      />
      <pointLight position={[0, 6, -6]} intensity={18} color="#FFD9A8" distance={20} />
      <Table />
      <Board />
      {lastMove && <Highlights path={lastMove.pathSquares} />}
      <Pieces fen={fen} lastMove={lastMove} captured={captured} />
    </Canvas>
  );
}
