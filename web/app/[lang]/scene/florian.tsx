import { useFrame, useLoader } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { type Group, MathUtils, MeshDepthMaterial, NoColorSpace, PlaneGeometry, RGBADepthPacking, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector2, Vector3 } from "three";
import { ANCHORS } from "./desk";
import { type Play, shape } from "./play";

/**
 * Florian is a drawing with a relief: a sheet pushed forward by a depth image, so his head can turn a little.
 * The shader moves the irises, closes the eyelids and opens the mouth. Its numbers are pixels of the drawing.
 */
const FILES = ["/florian/florian.webp", "/florian/iris.webp", "/florian/relief.png"];
const SHEET = { x: 80, y: 10, w: 864, h: 970 }; // the part of the drawing in the file
const METRE = 1501 / 1.28; // pixels per metre
const HEAD = new Vector3(-0.005, 1.23, -0.6);
const NECK = new Vector2(512, 500);

const BLINK = 180; // ms

const vertexShader = /* glsl */ `
  uniform sampler2D relief;
  uniform vec2 turn, neck;
  uniform float tilt, breath;
  uniform vec4 sheet;
  uniform float metre;
  varying vec2 pixel;

  void main() {
    pixel = sheet.xy + vec2(uv.x, 1.0 - uv.y) * sheet.zw;
    float depth = (texture2D(relief, uv).r * 0.3 - 0.15) * 1.28;
    vec3 p = vec3(position.xy, depth);
    vec3 pivot = vec3((neck.x - sheet.x - sheet.z * 0.5) / metre, (sheet.y + sheet.w * 0.5 - neck.y) / metre, 0.02);

    // The head turns around the neck, the shoulders follow the breath.
    float head = smoothstep(neck.y + 75.0, neck.y - 45.0, pixel.y);
    vec3 q = p - pivot;
    vec3 a = vec3(turn.y, turn.x, tilt) * head;
    q.xz = mat2(cos(a.y), -sin(a.y), sin(a.y), cos(a.y)) * q.xz;
    q.yz = mat2(cos(a.x), sin(a.x), -sin(a.x), cos(a.x)) * q.yz;
    q.xy = mat2(cos(a.z), sin(a.z), -sin(a.z), cos(a.z)) * q.xy;
    p = q + pivot;
    p.y += breath * smoothstep(neck.y + 420.0, neck.y + 60.0, pixel.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D drawing, iris;
  uniform vec4 sheet;
  uniform vec2 gaze;
  uniform float blink, mouth, round;
  varying vec2 pixel;

  vec4 draw(vec2 p) { return texture2D(drawing, vec2((p.x - sheet.x) / sheet.z, 1.0 - (p.y - sheet.y) / sheet.w)); }

  // Curves measured on the drawing, for t from -1 to 1.
  float curve(float t, vec3 high, vec3 low) {
    t = clamp(t, -1.0, 1.0);
    return ((((high.x * t + high.y) * t + high.z) * t + low.x) * t + low.y) * t + low.z;
  }

  vec3 eye(vec3 color, vec2 p, vec2 center, float middle, float width, vec3 top1, vec3 top2, vec3 low1, vec3 low2) {
    float t = (p.x - middle) / width;
    float top = curve(t, top1, top2), low = curve(t, low1, low2);
    float inside = smoothstep(top - 0.3, top + 0.9, p.y) * smoothstep(low + 0.5, low - 0.7, p.y) * step(abs(t), 1.0);
    vec2 at = (p - center - gaze) / 19.8;
    vec4 ball = texture2D(iris, vec2(at.x, -at.y) * 0.5 + 0.5) * step(max(abs(at.x), abs(at.y)), 1.0);
    float shade = 1.0 - 0.3 * exp(-max(p.y - top, 0.0) / 4.0);
    color = mix(color, ball.rgb * shade, ball.a * inside);

    // The lashes come down with the edge of the lid. Behind them, the lid has the colour of the skin under the eye.
    float fall = blink * (low - top);
    float edge = top + fall;
    float above = edge - p.y;
    float from = above < 5.0 ? top - above : top - 5.0 - (above - 5.0) * 6.0 / (6.0 + fall);
    float lid = step(0.02, blink) * step(abs(t), 1.0) * smoothstep(-0.6, 0.6, above) * step(top - 11.0, p.y);
    vec3 skin = draw(vec2(p.x, low + 9.0)).rgb * 0.94;
    vec3 lidColor = mix(draw(vec2(p.x, from)).rgb, skin, smoothstep(3.0, 7.0, above) * smoothstep(top - 5.0, top + 2.0, p.y));
    return mix(color, lidColor, lid);
  }

  void main() {
    // The mouth: what is under the line of the lips goes down, and the inside appears in the gap.
    vec2 p = pixel;
    float t = (p.x - 504.35) / 62.35;
    float line = curve(t, vec3(3.685, -7.504, -4.812), vec3(-2.509, -8.488, 398.652));
    float u = t / (0.86 - 0.36 * round);
    float arch = pow(max(1.0 - u * u, 0.0), 0.7);
    float gap = mouth * 21.0 * arch;
    float rise = mouth * 3.0 * arch;
    float below = p.y - line;
    float jaw = mouth * 11.0 * smoothstep(1.0, 0.35, abs(p.x - 510.0) / 145.0);
    if (below > gap) {
      float far = below - gap;
      float move = mix(gap, jaw, smoothstep(0.0, 46.0, far)) * smoothstep(175.0, 105.0, below);
      p.y = max(p.y - move, line + min(gap, 1.8)); // not the dark line itself
    } else if (below < 0.0) {
      p.y += rise * exp(-below * below / 260.0);
      p.y = min(p.y, line - min(gap, 1.4));
    }

    vec4 color = draw(p);
    if (color.a < 0.02) discard;
    // The room: away from the window it is darker, and his body meets the desk in its shade.
    color.rgb *= mix(1.03, 0.86, smoothstep(330.0, 760.0, pixel.x)) * mix(1.0, 0.6, smoothstep(690.0, 860.0, pixel.y));

    // From the upper lip, raised, to the lower lip, lowered.
    float from = pixel.y - line + rise, size = gap + rise;
    float inside = smoothstep(0.0, 1.3, from) * smoothstep(0.0, 1.3, size - from) * step(abs(u), 1.0) * smoothstep(0.5, 3.0, size);
    vec3 deep = mix(vec3(0.10, 0.018, 0.018), vec3(0.23, 0.045, 0.045), clamp(from / 22.0, 0.0, 1.0));
    float tongue = smoothstep(1.0, 0.75, length(vec2(u / 0.55, (from - size - 1.0) / 8.5)));
    deep = mix(deep, vec3(0.52, 0.15, 0.13), tongue * 0.85);
    float bite = 7.0 * sqrt(max(1.0 - u * u * 1.25, 0.0));
    float teeth = smoothstep(bite + 0.6, bite - 0.6, from) * smoothstep(0.88, 0.8, abs(u));
    deep = mix(deep, vec3(0.80, 0.70, 0.58) * (0.62 + 0.38 * smoothstep(0.0, 4.5, from)) * (1.0 - 0.45 * u * u), teeth);
    color.rgb = mix(color.rgb, deep, inside);

    color.rgb = eye(color.rgb, pixel, vec2(433.6, 298.3), 432.0, 32.0,
      vec3(-0.543, 4.247, 0.667), vec3(19.64, -1.141, 279.142), vec3(3.022, -4.093, -1.16), vec3(-6.972, -3.617, 316.3));
    color.rgb = eye(color.rgb, pixel, vec2(556.4, 283.7), 557.5, 33.5,
      vec3(1.211, 7.301, -6.49), vec3(16.047, -0.774, 263.794), vec3(-1.436, -5.566, -1.539), vec3(-5.39, -3.531, 300.483));
    gl_FragColor = color;
    #include <colorspace_fragment>
  }
`;

export function Florian({ play, still }: { play: RefObject<Play>; still: boolean }) {
  const [drawing, iris, relief] = useLoader(TextureLoader, FILES);
  const { geometry, material, shadow, u } = useMemo(() => {
    drawing.colorSpace = iris.colorSpace = SRGBColorSpace;
    relief.colorSpace = NoColorSpace;
    drawing.anisotropy = 8;
    const u = {
      drawing: { value: drawing }, iris: { value: iris }, relief: { value: relief },
      sheet: { value: [SHEET.x, SHEET.y, SHEET.w, SHEET.h] }, metre: { value: METRE }, neck: { value: NECK },
      turn: { value: new Vector2() }, tilt: { value: 0 }, breath: { value: 0 },
      gaze: { value: new Vector2() }, blink: { value: 0 }, mouth: { value: 0 }, round: { value: 0 },
    };
    return {
      u,
      geometry: new PlaneGeometry(SHEET.w / METRE, SHEET.h / METRE, 108, 121),
      material: new ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, transparent: true, toneMapped: false }),
      shadow: new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: drawing, alphaTest: 0.5 }),
    };
  }, [drawing, iris, relief]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); shadow.dispose(); }, [geometry, material, shadow]);

  const body = useRef<Group>(null);
  const state = useRef({ yaw: 0, pitch: 0, talk: 0, blink: 2000 });

  useFrame(({ camera }, elapsed) => {
    // The sheet half follows the camera: it never shows its side.
    body.current!.rotation.y = Math.atan2(camera.position.x - HEAD.x, camera.position.z - HEAD.z) * 0.6;
    if (still) return;
    const now = performance.now();
    const s = state.current;
    const { thinking, end, target } = play.current;
    const speaking = now < end;
    const ease = (speed: number) => 1 - Math.exp(-speed * Math.min(elapsed, 0.05));

    // Where he looks, from -1 to 1: the object he talks about, up while he thinks, otherwise the visitor.
    let [yaw, pitch] = [0, 0];
    if (speaking && target) {
      const to = ANCHORS[target];
      if ((now / 1000) % 4 < 2.2) [yaw, pitch] = [Math.sign(to.x - HEAD.x), (to.y - HEAD.y) * 1.2]; // and back to the visitor
    } else if (thinking) {
      [yaw, pitch] = [-0.7, 0.8];
    }
    s.yaw += (MathUtils.clamp(yaw, -1, 1) - s.yaw) * ease(5);
    s.pitch += (MathUtils.clamp(pitch, -1, 1) - s.pitch) * ease(5);
    s.talk += (Number(speaking) - s.talk) * ease(4);

    const t = now / 1000;
    u.gaze.value.set(s.yaw * 5, -s.pitch * (s.pitch < 0 ? 1.6 : 3)); // further, the eyes would squint
    u.turn.value.set(s.yaw * 0.17 + s.talk * Math.sin(t * 1.9) * 0.035, -s.pitch * 0.07 + s.talk * Math.sin(t * 5.1) * 0.022);
    u.tilt.value = Math.sin(t * 0.6) * 0.01 + s.talk * Math.sin(t * 2.7) * 0.025;
    u.breath.value = Math.sin(t * 1.5) * 0.0025;
    const [open, round] = shape(play.current, now);
    u.mouth.value += (open - u.mouth.value) * ease(26);
    u.round.value += (round - u.round.value) * ease(16);
    if (now > s.blink + BLINK) s.blink = now + 1800 + Math.random() * 3600;
    u.blink.value = now > s.blink ? Math.sin(((now - s.blink) / BLINK) * Math.PI) : 0;
  });

  return (
    <group ref={body} position={[HEAD.x, 0, HEAD.z]}>
      <mesh geometry={geometry} material={material} customDepthMaterial={shadow} position={[(SHEET.x + SHEET.w / 2 - 512) / METRE, 0.808 + (0.5 * 1501 + 35 - SHEET.y - SHEET.h / 2) / METRE, 0]} castShadow />
      {[-0.11, 0.11].map((x) => <Leg key={x} x={x} />)}
    </group>
  );
}

/** Seen under the desk, on a phone. */
function Leg({ x }: { x: number }) {
  return (
    <group position={[x, 0, 0.3]}>
      <mesh position={[0, 0.27, 0]} castShadow>
        <capsuleGeometry args={[0.068, 0.32, 8, 20]} />
        <meshStandardMaterial color="#1f2333" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.44, -0.13]} rotation-x={Math.PI / 2} castShadow>
        <capsuleGeometry args={[0.068, 0.26, 8, 20]} />
        <meshStandardMaterial color="#1f2333" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.045, 0.05]} scale={[0.05, 0.045, 0.125]} castShadow>
        <sphereGeometry args={[1, 20, 14]} />
        <meshStandardMaterial color="#4a2e20" roughness={0.45} />
      </mesh>
    </group>
  );
}
