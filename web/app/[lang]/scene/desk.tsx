import { useLoader } from "@react-three/fiber";
import { useEffect, useMemo, type ReactNode } from "react";
import { CanvasTexture, SRGBColorSpace, TextureLoader, Vector2, Vector3 } from "three";
import type { Target } from "./play";
import { Box } from "./shapes";

type Draw = (context: CanvasRenderingContext2D, w: number, h: number) => void;

const TOP = 0.76; // height of the desk, in metres

/** Position of each object the visitor can click, and of its label. */
export const ANCHORS: Record<Target, Vector3> = {
  medal: new Vector3(0.43, TOP + 0.4, 0.08),
  monitor: new Vector3(-0.7, TOP + 0.52, -0.02),
  certificates: new Vector3(1.03, 1.9, -1.7),
};

export function Desk({ title, onPick }: { title?: string; onPick: (target: Target) => void }) {
  return (
    <group>
      <Pick target="monitor" onPick={onPick}><Monitor title={title} /></Pick>
      <Pick target="medal" onPick={onPick}><Medal /></Pick>
      <Pick target="certificates" onPick={onPick}>
        {CERTIFICATES.map((certificate) => <Certificate key={certificate.name} {...certificate} />)}
      </Pick>
      <Mug />
      <Keyboard />
      <Photo />
    </group>
  );
}

/** A mouse shortcut. The label of the object is a real button, for the keyboard and screen readers. */
function Pick({ target, onPick, children }: { target: Target; onPick: (target: Target) => void; children: ReactNode }) {
  const cursor = (value: string) => () => { document.body.style.cursor = value; };
  useEffect(() => cursor(""), []);
  return (
    <group
      onClick={(event) => { event.stopPropagation(); onPick(target); }}
      onPointerOver={cursor("pointer")}
      onPointerOut={cursor("")}
    >
      {children}
    </group>
  );
}

function useDrawing(w: number, h: number, draw: Draw, key?: string) {
  const texture = useMemo(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    draw(canvas.getContext("2d")!, w, h);
    const drawn = new CanvasTexture(canvas);
    drawn.colorSpace = SRGBColorSpace;
    drawn.anisotropy = 8;
    return drawn;
  }, [key]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

const font = (weight: number, size: number, family = "") =>
  `${weight} ${size}px ${family || getComputedStyle(document.documentElement).getPropertyValue("--font-geist") || "system-ui"}, sans-serif`;

/** Text on one line, made smaller until it fits. */
function fit(context: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, weight: number, size: number) {
  do context.font = font(weight, size); while (context.measureText(text).width > width && --size > 12);
  context.fillText(text, x, y);
}

const CODE = `export async function answer(question: string) {
  const sheets = await knowledge.search(question);
  const reply = await model.ask(question, sheets);

  // Every figure must come from a sheet.
  if (!checks.pass(reply, sheets)) {
    return retry(question);
  }
  return { text: reply, sources: sheets };
}

export const florian = {
  role: "full-stack developer",
  founder: "Overbound",
  finisher: ["IRONMAN", "Spartan Race"],
};`.split("\n");
const TOKENS: [RegExp, string][] = [
  [/^\/\/.*/, "#6b7a90"], [/^"[^"]*"/, "#a5d6a0"], [/^(export|async|function|const|await|return|if)\b/, "#c4a1ff"],
  [/^[a-zA-Z]+(?=\()/, "#82b7ff"], [/^[a-zA-Z]+/, "#e4e8f0"], [/^\s+/, ""], [/^./, "#93a0b5"],
];

/** The screen shows an editor, then the sheet behind the current answer. */
function Monitor({ title }: { title?: string }) {
  const screen = useDrawing(1600, 900, (c, w, h) => {
    c.fillStyle = "#12161f";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#1a202c";
    c.fillRect(0, 0, w, 58);
    c.fillRect(0, 0, 250, h);
    ["#ff6159", "#ffbd2e", "#28c941"].forEach((color, i) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(34 + i * 32, 29, 9, 0, 7);
      c.fill();
    });
    c.font = font(500, 23);
    ["app", "answer.ts", "checks.ts", "model.ts", "knowledge", "overbound.md", "jcdecaux.md", "profil.md"].forEach((name, i) => {
      c.fillStyle = i === 1 ? "#ffffff" : "#8d99ad";
      c.fillText(name, name.includes(".") ? 52 : 28, 112 + i * 42);
    });
    c.font = font(500, 27, "ui-monospace, Menlo, monospace");
    CODE.forEach((line, i) => {
      let [x, rest] = [340, line];
      const y = 118 + i * 45;
      c.fillStyle = "#4a566b";
      c.fillText(String(i + 1).padStart(2), 280, y);
      while (rest) {
        const [pattern, color] = TOKENS.find(([test]) => test.test(rest))!;
        const [token] = rest.match(pattern)!;
        c.fillStyle = color || "#fff";
        c.fillText(token, x, y);
        x += c.measureText(token).width;
        rest = rest.slice(token.length);
      }
    });
    if (!title) return;
    c.fillStyle = "rgb(12 16 24 / 0.86)";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#ffffff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    fit(c, title, w / 2, h / 2, w - 200, 600, 170);
  }, title);
  const metal = { color: "#b9bcc2", roughness: 0.28, metalness: 0.95 };
  return (
    <group position={[-0.7, TOP, -0.06]} rotation-y={0.42}>
      <Box size={[0.24, 0.008, 0.18]} at={[0, 0.004, -0.03]} {...metal} r={0.004} />
      <Box size={[0.05, 0.24, 0.012]} at={[0, 0.12, -0.06]} {...metal} r={0.005} />
      <Box size={[0.65, 0.385, 0.018]} at={[0, 0.315, -0.03]} color="#17181b" roughness={0.3} r={0.008} />
      <mesh position={[0, 0.317, -0.0205]}>
        <planeGeometry args={[0.632, 0.3555]} />
        <meshBasicMaterial map={screen} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Medal() {
  const engraving = (relief: boolean): Draw => (c, w) => {
    const [ground, line] = relief ? ["#808080", "#ffffff"] : ["#d9a441", "#f3cf7c"];
    c.fillStyle = ground;
    c.fillRect(0, 0, w, w);
    c.strokeStyle = c.fillStyle = line;
    c.lineWidth = 16;
    c.beginPath();
    c.arc(w / 2, w / 2, w * 0.44, 0, 7);
    c.stroke();
    c.textAlign = "center";
    fit(c, "OVERBOUND", w / 2, w * 0.58, w * 0.72, 800, 180);
    fit(c, "RACE 2026", w / 2, w * 0.71, w * 0.42, 600, 110);
    c.beginPath(); // the mountains
    [[0.27, 0.45], [0.42, 0.2], [0.51, 0.33], [0.58, 0.25], [0.73, 0.45]].forEach(([x, y]) => c.lineTo(w * x, w * y));
    c.fill();
  };
  const face = useDrawing(1024, 1024, engraving(false));
  const relief = useDrawing(1024, 1024, engraving(true));
  relief.colorSpace = "";
  const profile = useMemo(() => [[0, -0.006], [0.078, -0.006], [0.084, -0.003], [0.084, 0.005], [0.08, 0.0075], [0.077, 0.004], [0, 0.004]].map(([x, y]) => new Vector2(x, y)), []);
  const walnut = { color: "#4a2f1f", roughness: 0.45 };
  return (
    <group position={[0.43, TOP, 0.08]} rotation-y={-0.32}>
      <Box size={[0.2, 0.024, 0.1]} at={[0, 0.012, 0]} {...walnut} r={0.006} />
      <Box size={[0.014, 0.33, 0.014]} at={[0, 0.18, -0.025]} {...walnut} r={0.004} />
      <Box size={[0.08, 0.014, 0.045]} at={[0, 0.342, -0.012]} {...walnut} r={0.004} />
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.016, 0.28, 0.008]} rotation-z={side * -0.17}>
          <Box size={[0.03, 0.14, 0.002]} color="#1f4fd0" roughness={0.75} r={0.001} />
          <Box size={[0.007, 0.14, 0.0026]} color="#f2efe8" roughness={0.75} r={0.001} />
        </group>
      ))}
      <mesh position={[0, 0.205, 0.008]} rotation-x={Math.PI / 2} castShadow>
        <torusGeometry args={[0.012, 0.0028, 10, 24]} />
        <meshStandardMaterial color="#d9a441" roughness={0.25} metalness={1} />
      </mesh>
      <group position={[0, 0.125, 0.01]}>
        <mesh rotation-x={Math.PI / 2} castShadow>
          <latheGeometry args={[profile, 72]} />
          <meshStandardMaterial color="#d9a441" roughness={0.24} metalness={1} side={2} />
        </mesh>
        <mesh position-z={0.0045}>
          <circleGeometry args={[0.077, 64]} />
          <meshStandardMaterial map={face} bumpMap={relief} bumpScale={2.5} roughness={0.34} metalness={0.9} />
        </mesh>
      </group>
    </group>
  );
}

const CERTIFICATES = [
  { name: "CKAD", detail: "Kubernetes Application Developer", year: "2026", color: "#326ce5", y: 1.68 },
  { name: "AWS", detail: "Developer Associate", year: "2025", color: "#d9821b", y: 1.33 },
  { name: "PSM I", detail: "Professional Scrum Master", year: "2025", color: "#1f8a70", y: 0.98 },
];

function Certificate({ name, detail, year, color, y }: (typeof CERTIFICATES)[number]) {
  const paper = useDrawing(840, 600, (c, w, h) => {
    c.fillStyle = "#faf6ec";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = color;
    c.lineWidth = 5;
    c.strokeRect(74, 74, w - 148, h - 148);
    c.fillStyle = color;
    c.textAlign = "center";
    fit(c, name, w / 2, 295, w - 260, 700, 150);
    c.fillStyle = "#4d4741";
    fit(c, detail, w / 2, 375, w - 240, 500, 44);
    fit(c, year, w / 2, 440, w - 240, 500, 40);
  });
  return (
    <group position={[1.03, y, -1.735]}>
      <Box size={[0.42, 0.31, 0.024]} color="#5b3a25" roughness={0.45} r={0.006} />
      <mesh position-z={0.0125}>
        <planeGeometry args={[0.385, 0.275]} />
        <meshStandardMaterial map={paper} roughness={0.55} />
      </mesh>
    </group>
  );
}

function Mug() {
  const profile = useMemo(() => [[0, 0], [0.034, 0], [0.04, 0.006], [0.041, 0.09], [0.0395, 0.092], [0.037, 0.09], [0.036, 0.012], [0, 0.012]].map(([x, y]) => new Vector2(x, y)), []);
  const glaze = <meshPhysicalMaterial color="#2c4f8f" roughness={0.3} clearcoat={0.8} clearcoatRoughness={0.2} side={2} />;
  return (
    <group position={[-0.32, TOP, 0.18]} rotation-y={0.5}>
      <mesh castShadow receiveShadow><latheGeometry args={[profile, 48]} />{glaze}</mesh>
      <mesh position={[0.045, 0.048, 0]} scale={[0.85, 1.15, 1]} castShadow><torusGeometry args={[0.022, 0.0055, 14, 32]} />{glaze}</mesh>
      <mesh position-y={0.078} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.0372, 40]} />
        <meshStandardMaterial color="#2a150b" roughness={0.15} />
      </mesh>
    </group>
  );
}

/** Turned towards him, on his side of the desk. */
function Keyboard() {
  return (
    <group position={[0, TOP, -0.17]} rotation-y={Math.PI}>
      <Box size={[0.31, 0.014, 0.115]} at={[0, 0.007, 0]} color="#d7d8da" roughness={0.35} metalness={0.7} r={0.005} />
      {[0, 1, 2, 3, 4].map((row) =>
        Array.from({ length: row === 4 ? 7 : 14 }, (_, i) => {
          const wide = row === 4 && i === 3;
          const x = row === 4 ? [-0.137, -0.116, -0.094, 0, 0.094, 0.116, 0.137][i] : -0.1365 + i * 0.021;
          return <Box key={`${row} ${i}`} size={[wide ? 0.16 : 0.018, 0.006, 0.0185]} at={[x, 0.016, -0.043 + row * 0.0215]} color="#f4f3f0" roughness={0.6} r={0.0025} />;
        }),
      )}
    </group>
  );
}

/** His own photo, on the shelf. */
function Photo() {
  const photo = useLoader(TextureLoader, "/scene/summit.jpg");
  photo.colorSpace = SRGBColorSpace;
  return (
    <group position={[1.98, 1.72, -1.36]} rotation={[-0.12, -0.25, 0]}>
      <Box size={[0.2, 0.26, 0.016]} at={[0, 0.13, 0]} color="#2b2522" roughness={0.4} r={0.004} />
      <mesh position={[0, 0.13, 0.0085]}>
        <planeGeometry args={[0.172, 0.2293]} />
        <meshStandardMaterial map={photo} roughness={0.35} />
      </mesh>
    </group>
  );
}
