import { useLoader } from "@react-three/fiber";
import { useMemo } from "react";
import { type Group, Mesh, type MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, TextureLoader } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { Box, type Triple } from "./shapes";

/** Distances are in metres. The desk is at the origin, the visitor looks towards -z. */
const WALL = -1.75;
const WINDOW = { left: -2.75, right: 0.62, bottom: 0.84, top: 2.5 };

const PROPS: { file: string; at: Triple; turn?: number; scale?: number | Triple }[] = [
  { file: "wooden_table_02", at: [0, 0, 0], scale: [1.85, 0.95, 1.05] },
  { file: "modern_arm_chair_01", at: [0, 0, -0.78], scale: 1.12 },
  { file: "desk_lamp_arm_01", at: [-0.98, 0.8, -0.24], turn: -0.5, scale: 0.86 },
  { file: "potted_plant_04", at: [0.9, 0.76, -0.2], scale: 1.05 },
  { file: "binder_notebook", at: [0, 0.76, 0.2], turn: 0.12, scale: 0.8 },
  { file: "modern_wooden_cabinet", at: [-1.55, 0, -1.36], scale: [0.98, 0.98, 0.9] },
  { file: "potted_plant_02", at: [-2.05, 0.665, -1.34], scale: 0.95 },
  { file: "Camera_01", at: [-0.75, 0.667, -1.3], turn: 0.5, scale: 1.25 },
  { file: "steel_frame_shelves_03", at: [2.42, 0, -1.42], scale: 1.04 },
  { file: "ceramic_vase_01", at: [1.6, 2.42, -1.45], scale: 0.9 },
];

const FILES = PROPS.map(({ file }) => `/models/${file}.glb`);

export function Room() {
  return (
    <group>
      <Shell />
      <View />
      <Props />
      <Books at={[1.52, 1.345, -1.42]} length={0.62} seed={5} />
      <Books at={[2.55, 1.66, -1.42]} length={0.85} seed={11} />
      <Books at={[2.62, 0.83, -1.42]} length={0.7} seed={23} />
      <Books at={[2.5, 2.07, -1.42]} length={0.5} seed={31} />
    </group>
  );
}

function Props() {
  const models = useLoader(GLTFLoader, FILES, (loader) => { loader.setMeshoptDecoder(MeshoptDecoder); });
  useMemo(() => {
    models.forEach(({ scene }, i) => scene.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.castShadow = node.receiveShadow = true;
      const material = node.material as MeshStandardMaterial;
      if (material.map) material.map.anisotropy = 8;
      if (PROPS[i].file === "wooden_table_02") material.color.set("#cfd3c4"); // less red
      if (PROPS[i].file === "steel_frame_shelves_03") material.envMapIntensity = 0.7;
    }));
  }, [models]);
  return PROPS.map(({ file, at, turn = 0, scale = 1 }, i) => (
    <primitive key={file} object={models[i].scene as Group} position={at} rotation-y={turn} scale={scale} />
  ));
}

/** Four pieces of wall around the opening. The UVs follow the position, so that the plaster is continuous. */
function wallGeometries() {
  const { left, right, bottom, top } = WINDOW;
  return [[-9, left, 0, 5], [right, 9, 0, 5], [left, right, 0, bottom], [left, right, top, 5]].map(([x0, x1, y0, y1]) => {
    const geometry = new PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, WALL);
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 2, position.getY(i) / 2);
    return geometry;
  });
}

function Shell() {
  const textures = useLoader(TextureLoader, [
    "/scene/beige_wall_001_Diffuse.jpg", "/scene/beige_wall_001_nor_gl.jpg",
    "/scene/herringbone_parquet_Diffuse.jpg", "/scene/herringbone_parquet_nor_gl.jpg",
  ]);
  const [wall, wallRelief, floor, floorRelief] = useMemo(() => {
    textures.forEach((texture, i) => {
      texture.wrapS = texture.wrapT = RepeatWrapping;
      texture.anisotropy = 8;
      if (i % 2 === 0) texture.colorSpace = SRGBColorSpace;
      if (i > 1) texture.repeat.set(9, 6);
      texture.needsUpdate = true;
    });
    return textures;
  }, [textures]);

  const { left, right, bottom, top } = WINDOW;
  const [w, h] = [right - left, top - bottom];
  const pieces = useMemo(wallGeometries, []);
  const wood = { color: "#e9dfcf", roughness: 0.5 };
  return (
    <group>
      {pieces.map((geometry, i) => (
        <mesh key={i} geometry={geometry} receiveShadow>
          <meshStandardMaterial map={wall} normalMap={wallRelief} color="#f3ece4" roughness={0.95} />
        </mesh>
      ))}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 2.2]} receiveShadow>
        <planeGeometry args={[18, 8]} />
        <meshStandardMaterial map={floor} normalMap={floorRelief} roughness={0.55} color="#e6dccf" />
      </mesh>
      <Box size={[18, 0.11, 0.025]} at={[0, 0.055, WALL + 0.012]} {...wood} r={0.006} />

      {/* The window: reveal, frame, two mullions and a sill. */}
      <Box size={[0.03, h, 0.26]} at={[left, bottom + h / 2, WALL - 0.12]} {...wood} r={0.004} />
      <Box size={[0.03, h, 0.26]} at={[right, bottom + h / 2, WALL - 0.12]} {...wood} r={0.004} />
      <Box size={[w, 0.03, 0.26]} at={[left + w / 2, top, WALL - 0.12]} {...wood} r={0.004} />
      <Box size={[w + 0.16, 0.045, 0.36]} at={[left + w / 2, bottom, WALL - 0.08]} {...wood} r={0.012} />
      {[left + 0.03, left + w / 3, left + (2 * w) / 3, right - 0.03].map((x) => (
        <Box key={x} size={[0.055, h, 0.05]} at={[x, bottom + h / 2, WALL - 0.2]} {...wood} r={0.01} />
      ))}
      {[bottom + 0.045, top - 0.045].map((y) => (
        <Box key={y} size={[w, 0.06, 0.05]} at={[left + w / 2, y, WALL - 0.2]} {...wood} r={0.01} />
      ))}
      <Curtain x={left - 0.2} />
      <Curtain x={right + 0.02} narrow />
      <Box size={[w + 1, 0.025, 0.025]} at={[left + w / 2, top + 0.13, WALL + 0.09]} color="#3a2d24" roughness={0.4} metalness={0.6} r={0.012} />
    </group>
  );
}

/** Linen, in regular folds. */
function Curtain({ x, narrow }: { x: number; narrow?: boolean }) {
  const geometry = useMemo(() => {
    const cloth = new PlaneGeometry(narrow ? 0.22 : 0.5, 2.62, narrow ? 50 : 110, 24);
    const { position } = cloth.attributes;
    for (let i = 0; i < position.count; i++) {
      const [u, v] = [position.getX(i), position.getY(i)];
      position.setZ(i, Math.sin(u * 62 + Math.sin(v * 2) * 0.4) * (0.028 - v * 0.006));
    }
    cloth.computeVertexNormals();
    return cloth;
  }, [narrow]);
  return (
    <mesh geometry={geometry} position={[x, 1.33, WALL + 0.09]} castShadow receiveShadow>
      <meshStandardMaterial color="#efe3d0" roughness={0.95} side={2} />
    </mesh>
  );
}

/**
 * Geneva, the Jet d'eau and Mont Blanc. It stands behind the window, so it slides when the camera moves.
 * Photo: "Jet d'eau - Mont Blanc" by lilo9948, CC BY-SA 4.0. The foreground was raised to bring the two closer.
 */
function View() {
  const photo = useLoader(TextureLoader, "/scene/geneva.jpg");
  photo.colorSpace = SRGBColorSpace;
  photo.anisotropy = 8;
  const plane = useMemo(() => {
    const [w, h, top, sky] = [4.04, 4.04 * (745 / 1400), 2.33, 0.7];
    const geometry = new PlaneGeometry(w, h + sky).translate(0, top + sky - (h + sky) / 2, 0);
    const { uv } = geometry.attributes;
    // Above the photo, its last row goes on: the sky is even there.
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * ((h + sky) / h));
    return geometry;
  }, []);
  return (
    <mesh geometry={plane} position={[-0.88, 0.03, -2.12]}>
      <meshBasicMaterial map={photo} color="#fff4ec" toneMapped={false} />
    </mesh>
  );
}

const CLOTH = ["#7a3b2e", "#2f4858", "#c99a4b", "#4c5b45", "#e3d5bd", "#8c5a3c", "#33363f", "#a8553a", "#d8c3a0", "#54708a"];

function Books({ at, length, seed }: { at: Triple; length: number; seed: number }) {
  const books = useMemo(() => {
    let state = seed;
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 5; i++) random();
    const list: { x: number; size: Triple; color: string; lean: number }[] = [];
    for (let x = 0; x < length;) {
      const size: Triple = [0.018 + random() * 0.03, 0.19 + random() * 0.09, 0.14 + random() * 0.05];
      const last = x + size[0] >= length;
      list.push({ x: x + size[0] / 2 + (last ? 0.03 : 0), size, color: CLOTH[Math.floor(random() * CLOTH.length)], lean: last ? 0.2 : 0 });
      x += size[0] + 0.0015;
    }
    return list;
  }, [length, seed]);
  return (
    <group position={at}>
      {books.map(({ x, size: [w, h, d], color, lean }) => (
        <group key={x} position={[x, 0, 0]} rotation-z={lean}>
          <Box size={[w, h, d]} at={[0, h / 2, d / 2 - 0.08]} color={color} roughness={0.8} r={0.004} />
          <Box size={[w * 0.72, h - 0.01, d]} at={[0, h / 2 + 0.002, d / 2 - 0.086]} color="#efe6d2" roughness={0.9} r={0.001} />
          <Box size={[w + 0.0006, 0.004, 0.02]} at={[0, h * 0.82, d - 0.0895]} color="#d9b36a" roughness={0.35} metalness={0.8} r={0.001} />
          <Box size={[w + 0.0006, 0.004, 0.02]} at={[0, h * 0.2, d - 0.0895]} color="#d9b36a" roughness={0.35} metalness={0.8} r={0.001} />
        </group>
      ))}
    </group>
  );
}
