export type Target = "medal" | "monitor" | "certificates";
export type Speech = { text: string; target?: Target; title?: string };

/** How far the mouth opens, and how round it is, from 0 to 1. */
export type Shape = [open: number, round: number];

/** What Florian is doing. The scene reads it on every frame, without a React render. Times are in ms. */
export type Play = { thinking: boolean; mouth: Shape[]; start: number; end: number; target?: Target };

export const WORD = 45; // ms between two words of an answer: the text appears while he speaks
const SHAPE = 95; // ms per position of the mouth
const SHAPES: Record<string, Shape> = {
  a: [1, 0], e: [0.65, 0], i: [0.4, 0], o: [0.8, 0.8], u: [0.5, 1], y: [0.4, 0.2],
  m: [0, 0], b: [0, 0], p: [0, 0], f: [0.2, 0], v: [0.2, 0], l: [0.45, 0], r: [0.45, 0.2],
};
const CLOSED: Shape = [0, 0];

/** The mouth follows the letters of the text: wide on a, round on o and u, closed on m, b and p. */
export const mouthShapes = (text: string) =>
  [...text.toLowerCase().normalize("NFD")].flatMap((letter) => SHAPES[letter] ? [SHAPES[letter]] : []);

export const speechTime = (text: string) => Math.max(1200, text.split(" ").length * WORD + 400);

export function shape({ mouth, start, end }: Play, now: number) {
  if (now >= end || !mouth.length) return CLOSED;
  return mouth[Math.floor((now - start) / SHAPE) % mouth.length];
}
