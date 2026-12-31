import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { useIsDark } from "@/lib/theme";

export type CityLead = { at: [number, number]; company: string; fit: number; reason: string; side?: "left" | "right" };

const BLOCK = 1.25;
const SPAN = 6; // grid runs -SPAN..SPAN
const CUT = 7.2; // keep cells within this many blocks of the centre
const PLINTH = CUT * BLOCK + 0.6;
const WHITE = "#f7f7f4";
const LEAD = "#ffe600";
const SKY = "#0b0c10";
const STREETS_X = [-6, -3, 0, 3, 6]; // i % 3 === 0
const STREETS_Z = [-4, 0, 4]; // j % 4 === 0

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/* ---------- night textures (made once, shared) ---------- */

let windowTex: THREE.CanvasTexture[] | null = null;
function windowTextures() {
  if (windowTex) return windowTex;
  windowTex = [0, 1, 2, 3, 4, 5].map((v) => {
    const r = rand(101 + v * 37);
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, 64, 128);
    const lit = 0.22 + v * 0.06;
    for (let row = 0; row < 10; row++) {
      for (let col = 0; col < 4; col++) {
        const k = r();
        if (k > lit) continue;
        const tone = r();
        g.fillStyle = tone < 0.62 ? "#ffc56b" : tone < 0.9 ? "#ffe9b8" : "#bcd9ff";
        g.globalAlpha = 0.55 + r() * 0.45;
        g.fillRect(col * 16 + 4, row * 12.8 + 3, 8, 7);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    return t;
  });
  return windowTex;
}

let glowTex: THREE.CanvasTexture | null = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.18, "rgba(255,255,255,0.7)");
  grd.addColorStop(0.5, "rgba(255,255,255,0.12)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

/* ---------- buildings ---------- */

type B = { x: number; z: number; h: number; w: number; d: number; lead: boolean; kind: number; roof: number; win: number };

function NightBox({ size, pos, lead, win }: { size: [number, number, number]; pos: [number, number, number]; lead?: boolean; win: number }) {
  const mats = useMemo(() => {
    const roof = new THREE.MeshStandardMaterial({ color: lead ? "#ffe600" : "#24262e", roughness: 0.9, emissive: lead ? "#ffd000" : "#000000", emissiveIntensity: lead ? 0.9 : 0 });
    let side: THREE.Material;
    if (lead) {
      side = new THREE.MeshStandardMaterial({ color: LEAD, emissive: "#ffd400", emissiveIntensity: 1.1, roughness: 0.6, toneMapped: false });
    } else {
      const t = windowTextures()[win].clone();
      t.repeat.set(Math.max(1, Math.round(size[0] * 1.6)) / 4 * 2, Math.max(0.4, size[1] / 1.25));
      t.needsUpdate = true;
      side = new THREE.MeshStandardMaterial({ color: "#1c1e25", roughness: 0.85, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: 1.35 });
    }
    return [side, side, roof, roof, side, side];
  }, [lead, win, size[0], size[1]]);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  return (
    <mesh position={pos} material={mats} castShadow receiveShadow>
      <boxGeometry args={size} />
    </mesh>
  );
}

function Block({ size, pos, lead, night, win }: { size: [number, number, number]; pos: [number, number, number]; lead?: boolean; night: boolean; win: number }) {
  if (night) return <NightBox size={size} pos={pos} lead={lead} win={win} />;
  return (
    <RoundedBox args={size} radius={0.025} smoothness={2} position={pos} castShadow receiveShadow>
      <meshStandardMaterial color={lead ? LEAD : WHITE} emissive={lead ? LEAD : "#000"} emissiveIntensity={lead ? 0.28 : 0} roughness={lead ? 0.7 : 0.9} />
    </RoundedBox>
  );
}

function Building({ x, z, h, w, d, lead, kind, roof, win, night }: B & { night: boolean }) {
  const y0 = 0.3;
  const p = { lead, night, win };
  if (kind === 1 && h > 1.4) {
    const ph = 0.45 + roof * 0.3;
    const th = h - ph;
    return (
      <group position={[x, y0, z]}>
        <Block size={[w, ph, d]} pos={[0, ph / 2, 0]} {...p} />
        <Block size={[w * 0.62, th, d * 0.62]} pos={[w * 0.1, ph + th / 2, -d * 0.08]} {...p} />
      </group>
    );
  }
  if (kind === 2) {
    return (
      <group position={[x, y0, z]}>
        <Block size={[w * 0.55, h, d]} pos={[-w * 0.22, h / 2, 0]} {...p} />
        <Block size={[w * 0.5, h * 0.62, d * 0.8]} pos={[w * 0.25, (h * 0.62) / 2, d * 0.1]} {...p} />
      </group>
    );
  }
  return (
    <group position={[x, y0, z]}>
      <Block size={[w, h, d]} pos={[0, h / 2, 0]} {...p} />
      {roof > 0.55 && <Block size={[w * 0.3, 0.14, d * 0.3]} pos={[w * 0.18, h + 0.07, d * 0.15]} {...p} win={(win + 1) % 6} />}
    </group>
  );
}

function Tree({ x, z, s, night }: { x: number; z: number; s: number; night: boolean }) {
  return (
    <mesh position={[x, 0.3 + 0.22 * s, z]} castShadow>
      <sphereGeometry args={[0.22 * s, 16, 12]} />
      <meshStandardMaterial color={night ? "#1b2620" : "#dcdcd6"} roughness={1} />
    </mesh>
  );
}

/* ---------- night street life ---------- */

function streetLength(c: number) {
  const R = CUT * BLOCK - 0.3;
  return Math.abs(c) >= R ? 0 : 2 * Math.sqrt(R * R - c * c);
}

function Roads() {
  // faint sodium wash along each street
  const strips = [
    ...STREETS_X.map((i) => ({ x: i * BLOCK, z: 0, len: streetLength(i * BLOCK), rot: 0 })),
    ...STREETS_Z.map((j) => ({ x: 0, z: j * BLOCK, len: streetLength(j * BLOCK), rot: Math.PI / 2 })),
  ].filter((s) => s.len > 0);
  return (
    <group>
      {strips.map((s, k) => (
        <mesh key={k} position={[s.x, 0.302, s.z]} rotation={[-Math.PI / 2, 0, s.rot]}>
          <planeGeometry args={[0.42, s.len]} />
          <meshBasicMaterial color="#ff9a3c" transparent opacity={0.09} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
    </group>
  );
}

function StreetLamps() {
  const geo = useMemo(() => {
    const pts: number[] = [];
    const R = CUT * BLOCK - 0.4;
    for (const i of STREETS_X) {
      const x = i * BLOCK;
      const half = streetLength(x) / 2;
      for (let z = -half + 0.3; z < half; z += 0.85) for (const o of [-0.3, 0.3]) if (Math.hypot(x + o, z) < R) pts.push(x + o, 0.42, z);
    }
    for (const j of STREETS_Z) {
      const z = j * BLOCK;
      const half = streetLength(z) / 2;
      for (let x = -half + 0.3; x < half; x += 0.85) for (const o of [-0.3, 0.3]) if (Math.hypot(x, z + o) < R) pts.push(x, 0.42, z + o);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <points geometry={geo}>
      <pointsMaterial map={glowTexture()} color="#ffb15c" size={0.55} transparent opacity={0.85} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </points>
  );
}

type Car = { axis: "x" | "z"; line: number; lane: number; dir: number; speed: number; t: number; half: number };

function Traffic({ count = 46, animate }: { count?: number; animate: boolean }) {
  const cars = useMemo<Car[]>(() => {
    const r = rand(77);
    const lines = [...STREETS_X.map((i) => ({ axis: "z" as const, line: i * BLOCK })), ...STREETS_Z.map((j) => ({ axis: "x" as const, line: j * BLOCK }))].filter((l) => streetLength(l.line) > 1);
    return Array.from({ length: count }, () => {
      const l = lines[Math.floor(r() * lines.length)];
      const dir = r() > 0.5 ? 1 : -1;
      const half = streetLength(l.line) / 2;
      return { axis: l.axis, line: l.line, lane: dir * 0.11, dir, speed: 0.5 + r() * 0.8, t: (r() * 2 - 1) * half, half };
    });
  }, [count]);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
    const col = new Float32Array(count * 3);
    cars.forEach((c, k) => {
      const head = c.dir > 0;
      col.set(head ? [1, 0.95, 0.82] : [1, 0.18, 0.12], k * 3);
    });
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, [cars, count]);
  useFrame((_, dt) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    cars.forEach((c, k) => {
      if (animate) {
        c.t += c.dir * c.speed * Math.min(dt, 0.05);
        if (c.t > c.half) c.t = -c.half;
        if (c.t < -c.half) c.t = c.half;
      }
      if (c.axis === "z") pos.setXYZ(k, c.line + c.lane, 0.34, c.t);
      else pos.setXYZ(k, c.t, 0.34, c.line + c.lane);
    });
    pos.needsUpdate = true;
  });
  return (
    <points geometry={geo}>
      <pointsMaterial map={glowTexture()} vertexColors size={0.34} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </points>
  );
}

function LeadGlow({ x, z, h }: { x: number; z: number; h: number }) {
  const ref = useRef<THREE.Sprite>(null);
  useFrame(({ clock }) => {
    const s = 3.2 + Math.sin(clock.getElapsedTime() * 1.6 + x) * 0.25;
    ref.current?.scale.set(s, s * 1.4, 1);
  });
  return (
    <group position={[x, 0, z]}>
      <sprite ref={ref} position={[0, 0.3 + h * 0.55, 0]}>
        <spriteMaterial map={glowTexture()} color="#ffd400" transparent opacity={0.42} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <pointLight position={[0, 0.3 + h + 0.4, 0]} color="#ffd84a" intensity={5} distance={4.5} decay={2} />
    </group>
  );
}

/* ---------- rings and markers ---------- */

function Pulse({ x, z, night }: { x: number; z: number; night: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const t = (clock.getElapsedTime() * 0.55 + Math.abs(x) * 0.17) % 1;
    if (ref.current) ref.current.scale.setScalar(0.7 + t * 1.5);
    if (mat.current) mat.current.opacity = (night ? 1 : 0.85) * (1 - t);
  });
  return (
    <mesh ref={ref} position={[x, 0.31, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.56, 0.62, 48]} />
      <meshBasicMaterial ref={mat} color={night ? "#ffe600" : "#111111"} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function Scan({ night }: { night: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const t = (clock.getElapsedTime() * 0.16) % 1;
    if (ref.current) ref.current.scale.setScalar(0.3 + t * (CUT * BLOCK + 0.2));
    if (mat.current) mat.current.opacity = (night ? 0.7 : 0.5) * (1 - t);
  });
  return (
    <mesh ref={ref} position={[0, 0.305, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.97, 1, 160]} />
      <meshBasicMaterial ref={mat} color={night ? "#ffe600" : "#111111"} transparent depthWrite={false} blending={night ? THREE.AdditiveBlending : THREE.NormalBlending} toneMapped={false} />
    </mesh>
  );
}

function Marker({ lead, y, night }: { lead: CityLead; y: number; night: boolean }) {
  return (
    <mesh position={[lead.at[0] * BLOCK, y, lead.at[1] * BLOCK]}>
      <sphereGeometry args={[0.07, 16, 16]} />
      <meshBasicMaterial color={night ? "#ffffff" : "#111111"} />
    </mesh>
  );
}

function Projector({ points, tagRefs }: { points: THREE.Vector3[]; tagRefs: React.RefObject<(HTMLDivElement | null)[]> }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    const boxes: { el: HTMLElement; inner: HTMLElement; x: number; y: number; left: boolean; w: number; h: number; vis: boolean }[] = [];
    points.forEach((p, i) => {
      const el = tagRefs.current?.[i];
      const inner = el?.firstElementChild as HTMLElement | null;
      if (!el || !inner) return;
      v.copy(p).project(camera);
      boxes.push({
        el, inner,
        x: ((v.x + 1) / 2) * size.width,
        y: ((1 - v.y) / 2) * size.height,
        left: ((v.x + 1) / 2) > 0.58,
        w: inner.offsetWidth + 14,
        h: inner.offsetHeight,
        vis: v.z < 1,
      });
    });
    // keep tags from covering each other: push later tags down until clear
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    boxes.sort((a, b) => a.y - b.y).forEach((b) => {
      const x0 = b.left ? b.x - b.w : b.x;
      const x1 = x0 + b.w;
      let top = b.y - b.h / 2;
      for (const r of placed) {
        if (x0 < r.x1 && x1 > r.x0 && top < r.y1 + 8 && top + b.h > r.y0 - 8) top = r.y1 + 8;
      }
      placed.push({ x0, x1, y0: top, y1: top + b.h });
      const dy = top - (b.y - b.h / 2);
      b.el.style.transform = `translate3d(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px, 0)`;
      b.el.style.opacity = b.vis ? "1" : "0";
      b.inner.style.transform = `translate(${b.left ? "calc(-100% - 14px)" : "14px"}, calc(-50% + ${dy.toFixed(1)}px))`;
    });
  });
  return null;
}

function Scene({ leads, seed, tagRefs, night, animate }: { leads: CityLead[]; seed: number; tagRefs: React.RefObject<(HTMLDivElement | null)[]>; night: boolean; animate: boolean }) {
  const { buildings, trees } = useMemo(() => {
    const r = rand(seed);
    const out: B[] = [];
    const tr: { x: number; z: number; s: number }[] = [];
    const leadKey = new Set(leads.map((l) => l.at.join(",")));
    for (let i = -SPAN; i <= SPAN; i++) {
      for (let j = -SPAN; j <= SPAN; j++) {
        const dist = Math.hypot(i, j);
        if (dist > CUT) continue;
        if (i % 3 === 0 || j % 4 === 0) {
          if (r() > 0.8 && dist < CUT - 0.4 && i % 3 !== 0 !== (j % 4 !== 0)) tr.push({ x: i * BLOCK + (r() - 0.5) * 0.5, z: j * BLOCK + (r() - 0.5) * 0.5, s: 0.7 + r() * 0.5 });
          continue;
        }
        const lead = leadKey.has(`${i},${j}`);
        const base = 0.35 + r() * 1.3 + Math.max(0, 3.8 - dist) * r() * 1.05;
        out.push({ x: i * BLOCK, z: j * BLOCK, h: lead ? Math.max(base, 1.4) + 0.8 : base, w: 0.74 + r() * 0.26, d: 0.74 + r() * 0.26, lead, kind: Math.floor(r() * 3), roof: r(), win: Math.floor(r() * 6) });
      }
    }
    return { buildings: out, trees: tr };
  }, [leads, seed]);

  const leadTops = leads.map((l) => {
    const b = buildings.find((b) => b.lead && b.x === l.at[0] * BLOCK && b.z === l.at[1] * BLOCK);
    return { lead: l, h: b?.h ?? 1, y: (b?.h ?? 1) + 0.3 + 0.35 };
  });
  const bg = night ? SKY : "#ececE8";

  return (
    <>
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, 34, 60]} />
      {night ? (
        <>
          <ambientLight intensity={0.35} color="#8ea2d8" />
          <hemisphereLight args={["#34406a", "#050507", 0.6]} />
          <directionalLight position={[-10, 16, 7]} intensity={0.55} color="#a9bcff" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-12} shadow-camera-right={12} shadow-camera-top={12} shadow-camera-bottom={-12} shadow-bias={-0.0005} shadow-normalBias={0.02} />
        </>
      ) : (
        <>
          <ambientLight intensity={1.0} />
          <hemisphereLight args={["#ffffff", "#c9c9c3", 0.8]} />
          <directionalLight position={[-10, 16, 7]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-12} shadow-camera-right={12} shadow-camera-top={12} shadow-camera-bottom={-12} shadow-bias={-0.0005} shadow-normalBias={0.02} />
          <directionalLight position={[8, 6, -6]} intensity={0.35} />
        </>
      )}
      <mesh position={[0, 0.15, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[PLINTH, PLINTH + 0.15, 0.3, 160]} />
        <meshStandardMaterial color={night ? "#14151a" : "#ffffff"} roughness={0.95} />
      </mesh>
      {night && (
        <mesh position={[0, 0.301, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[PLINTH - 0.04, PLINTH, 200]} />
          <meshBasicMaterial color="#ffe600" transparent opacity={0.35} toneMapped={false} />
        </mesh>
      )}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[140, 140]} />
        <shadowMaterial opacity={night ? 0.35 : 0.1} />
      </mesh>
      {night && <Roads />}
      {buildings.map((b, i) => <Building key={i + (night ? "n" : "d")} {...b} night={night} />)}
      {trees.map((t, i) => <Tree key={i} {...t} night={night} />)}
      {night && <StreetLamps />}
      {night && <Traffic animate={animate} />}
      <Scan night={night} />
      <Projector points={leadTops.map(({ lead, y }) => new THREE.Vector3(lead.at[0] * BLOCK, y, lead.at[1] * BLOCK))} tagRefs={tagRefs} />
      {leadTops.map(({ lead, y, h }) => (
        <group key={lead.company}>
          <Pulse x={lead.at[0] * BLOCK} z={lead.at[1] * BLOCK} night={night} />
          <Marker lead={lead} y={y} night={night} />
          {night && <LeadGlow x={lead.at[0] * BLOCK} z={lead.at[1] * BLOCK} h={h} />}
        </group>
      ))}
    </>
  );
}

export function City3D({ leads, tags = true, seed = 11, distance = 31, className }: { leads: CityLead[]; tags?: boolean; seed?: number; distance?: number; className?: string }) {
  const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const night = useIsDark();
  const d = distance / Math.sqrt(3);
  const tagRefs = useRef<(HTMLDivElement | null)[]>([]);
  const label = night
    ? "3D model of a city at night, windows and streets lit, with matching businesses glowing yellow: "
    : "3D model of a city with matching businesses marked in yellow: ";
  return (
    <div className={className} role="img" aria-label={label + leads.map((l) => `${l.company}, fit ${l.fit}, ${l.reason}`).join("; ")}>
      <Canvas key={night ? "night" : "day"} shadows dpr={[1, 2]} camera={{ position: [d, d * 0.95, d], fov: 30 }} gl={{ antialias: true }}>
        <Scene leads={leads} seed={seed} tagRefs={tagRefs} night={night} animate={!reduce} />
        <OrbitControls enableZoom={false} enablePan={false} autoRotate={!reduce} autoRotateSpeed={0.35} minPolarAngle={0.7} maxPolarAngle={1.05} target={[0, 0.9, 0]} />
      </Canvas>
      {tags && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          {leads.map((lead, i) => (
            <div key={lead.company} ref={(el) => { tagRefs.current[i] = el; }} className="absolute top-0 left-0 opacity-0 transition-opacity duration-300 will-change-transform">
              <div style={{ transform: "translate(14px, -50%)" }}>
                <div className="w-[160px] rounded-xl bg-white p-2.5 text-[12px] sm:w-[214px] sm:p-3 sm:text-[13px] leading-snug text-ink shadow-[0_14px_30px_-14px_rgba(0,0,0,0.4)] ring-1 ring-black/10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold">{lead.company}</span>
                    <span className="shrink-0 rounded-md bg-yellow px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums">Fit {lead.fit}</span>
                  </div>
                  <p className="mt-1 hidden text-soft sm:block">{lead.reason}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
