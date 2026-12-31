"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useSyncExternalStore, type RefObject } from "react";
import { MathUtils, type PerspectiveCamera, PMREMGenerator, Vector3 } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { ANCHORS, Desk } from "./desk";
import { Florian } from "./florian";
import { mouthShapes, type Play, type Speech, speechTime, type Target } from "./play";
import { Room } from "./room";

type Shot = { look: Vector3; from: Vector3; size: [number, number] };
const shot = (look: [number, number, number], from: [number, number, number], size: [number, number]): Shot => ({
  look: new Vector3(...look), from: new Vector3(...from).normalize(), size,
});

/** Each shot says what must fit in the free part of the page (width, height), and from which side. */
const HOME = shot([-0.06, 1.17, -0.2], [0, 0.1, 1], [1.95, 1.22]);
const SHOTS: Record<Target, Shot> = {
  medal: shot([0.25, 1.1, -0.1], [0.24, 0.1, 1], [1.1, 1.0]),
  monitor: shot([-0.42, 1.13, -0.1], [-0.12, 0.08, 1], [1.4, 1.05]),
  certificates: shot([0.5, 1.33, -0.6], [-0.12, 0.02, 1], [1.45, 1.25]),
};
/** Little room above the conversation, on a phone: only him. */
const CLOSE = shot([-0.01, 1.17, -0.6], [0, 0.04, 1], [0.62, 0.6]);
const LOW = 190; // pixels
const HOLD = 2500; // ms: the camera stays on the object after the last word
const FOV = 30;

type StageProps = {
  /** The part of the page that nothing covers: the camera frames the scene in it. */
  view: RefObject<HTMLElement | null>;
  pins: RefObject<HTMLElement | null>;
  thinking: boolean;
  speech?: Speech;
  onPick: (target: Target) => void;
  onReady: () => void;
};

export default function Stage({ view, pins, thinking, speech, onPick, onReady }: StageProps) {
  const still = useMedia("(prefers-reduced-motion: reduce)");
  const play = useRef<Play>({ thinking: false, mouth: [], start: 0, end: 0 });

  useEffect(() => { play.current.thinking = thinking; }, [thinking]);
  useEffect(() => {
    const now = performance.now();
    play.current = speech
      ? { thinking: false, mouth: mouthShapes(speech.text), start: now, end: now + speechTime(speech.text), target: speech.target }
      : { ...play.current, mouth: [], end: 0, target: undefined };
  }, [speech]);
  return (
    <Canvas shadows="percentage" dpr={[1, 2]} frameloop={still ? "demand" : "always"} camera={{ fov: FOV, near: 0.3, far: 40, position: [0, 1.4, 5] }}>
      <color attach="background" args={["#b59f8c"]} />
      <Reflections intensity={0.32} />
      <Light />
      <Suspense>
        <Room />
        <Desk title={speech?.target === "monitor" ? speech.title : undefined} onPick={onPick} />
        <Florian play={play} still={still} />
        <Camera view={view} pins={pins} play={play} still={still} onReady={onReady} />
        {still && <Redraw on={[thinking, speech]} />}
      </Suspense>
    </Canvas>
  );
}

/** End of the day: low sun from a window on the left of the visitor, pink sky behind, and the lamp just lit. */
function Light() {
  return (
    <>
      <hemisphereLight args={["#ffe9dc", "#7a6455", 0.8]} />
      <directionalLight
        position={[-3.4, 4.1, 4.2]} intensity={3.6} color="#ffc08a"
        castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0003} shadow-normalBias={0.012} shadow-radius={4}
      >
        <orthographicCamera attach="shadow-camera" args={[-4, 4, 3, -3, 0.5, 12]} />
      </directionalLight>
      <directionalLight position={[-1, 2.6, -5]} intensity={0.35} color="#ffb3b8" />
      <SunFrame />
      <pointLight position={[-0.72, 1.22, -0.1]} intensity={0.9} color="#ffbf73" distance={3} decay={1.8} />
    </>
  );
}

/** An unseen window in front of the sun: it only throws the shadow of its frame across the room. */
function SunFrame() {
  const bars: [number, number, number, number][] = [
    [-3, 0, 3.4, 6], [3.1, 0, 3.4, 6], [0, 2.75, 9, 3.4], [0, -2.7, 9, 3.4], [-0.45, 0, 0.09, 4], [0.5, 0, 0.09, 4], [0, 0.15, 4, 0.07],
  ];
  return (
    <group position={[-2.3, 3.0, 2.84]} onUpdate={(group) => group.lookAt(-3.4, 4.1, 4.2)}>
      {bars.map(([x, y, w, h], i) => (
        <mesh key={i} position={[x, y, 0]} castShadow>
          <planeGeometry args={[w, h]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} side={2} />
        </mesh>
      ))}
    </group>
  );
}

/** With reduced motion nothing moves, so the scene is drawn only when something changed. */
function Redraw({ on }: { on: unknown[] }) {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => invalidate(), on);
  return null;
}

/** Soft reflections, computed once: no image to download. */
function Reflections({ intensity }: { intensity: number }) {
  const { gl, scene } = useThree();
  const map = useMemo(() => {
    const generator = new PMREMGenerator(gl);
    const { texture } = generator.fromScene(new RoomEnvironment(), 0.04);
    generator.dispose();
    return texture;
  }, [gl]);
  useEffect(() => {
    scene.environment = map;
    scene.environmentIntensity = intensity;
  }, [scene, map, intensity]);
  return null;
}

function Camera({ view, pins, play, still, onReady }: Pick<StageProps, "view" | "pins" | "onReady"> & { play: RefObject<Play>; still: boolean }) {
  const { invalidate, gl } = useThree();
  const area = useRef<{ x: number; y: number; w: number; h: number }>(null);
  const now = useRef<{ look: Vector3; from: Vector3; distance: number; x: number; y: number }>(null);
  const point = useMemo(() => new Vector3(), []);

  useEffect(() => {
    const measure = () => {
      const { x, y, width, height } = view.current!.getBoundingClientRect();
      const { x: left, y: top } = gl.domElement.getBoundingClientRect();
      area.current = { x: x - left + width / 2, y: y - top + height / 2, w: Math.max(width, 1), h: Math.max(height, 1) };
      invalidate();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(view.current!);
    addEventListener("resize", measure);
    measure();
    return () => { observer.disconnect(); removeEventListener("resize", measure); };
  }, [view, gl, invalidate]);

  useFrame(({ camera: base, size }, elapsed) => {
    const camera = base as PerspectiveCamera;
    const { target, end } = play.current;
    const free = area.current;
    if (!free) return; // not measured yet
    const close = free.h < LOW;
    const showing = target && (still || performance.now() < end + HOLD);
    const { look, from, size: [w, h] } = close ? CLOSE : showing ? SHOTS[target] : HOME;
    // Distance at which the subject fits in the free area, in height and in width.
    const distance = (Math.max(h / free.h, w / free.w) * size.height) / (2 * Math.tan(MathUtils.degToRad(FOV / 2)));
    const goal = { distance, x: size.width / 2 - free.x, y: size.height / 2 - free.y };

    const first = !now.current;
    const c = (now.current ??= { ...goal, look: look.clone(), from: from.clone() });
    const k = still ? 1 : 1 - Math.exp(-2.6 * Math.min(elapsed, 0.05));
    c.look.lerp(look, k);
    c.from.lerp(from, k);
    for (const key of ["distance", "x", "y"] as const) c[key] += (goal[key] - c[key]) * k;
    camera.position.copy(c.look).addScaledVector(c.from, c.distance);
    camera.lookAt(c.look);
    camera.setViewOffset(size.width, size.height, c.x, c.y, size.width, size.height);
    camera.updateMatrixWorld();

    for (const pin of (pins.current?.children ?? []) as HTMLCollectionOf<HTMLElement>) {
      point.copy(ANCHORS[pin.dataset.target as Target]).project(camera);
      const [x, y] = [((point.x + 1) / 2) * size.width - free.x, ((1 - point.y) / 2) * size.height - free.y];
      // The label stays whole inside the free area, even when its object is cut by the edge.
      const [right, top, bottom] = [free.w / 2 - pin.offsetWidth / 2 - 8, pin.offsetHeight + 8 - free.h / 2, free.h / 2 - 8];
      pin.style.transform = `translate(${Math.round(free.x + MathUtils.clamp(x, -right, right))}px, ${Math.round(free.y + MathUtils.clamp(y, top, bottom))}px) translate(-50%, -100%)`;
      // While he shows an object, the camera is on it: the other labels would cover the picture.
      pin.style.visibility = close || showing ? "hidden" : "visible";
    }
    if (first) onReady();
  });
  return null;
}

function useMedia(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const list = matchMedia(query);
      list.addEventListener("change", changed);
      return () => list.removeEventListener("change", changed);
    },
    () => matchMedia(query).matches,
  );
}
