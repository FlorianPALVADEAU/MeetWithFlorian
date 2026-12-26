import type { CSSProperties } from "react";
import type { Lang } from "../api";

/** French punctuation keeps to its word: a "?" never starts a line. English has no such spaces, so it stays as it is. */
export const glue = (text: string) => text.replace(/ (?=[!?;:»%]|\d{3}\b)/g, "\u00a0").replace(/« /g, "«\u00a0");

/** The model sometimes forgets the space that French puts before these signs. */
const typeset = (text: string, lang: Lang) =>
  glue(lang === "fr" ? text.replace(/(\p{L})(?=[!?;])/gu, "$1 ") : text);

const isItem = (line: string) => /^[-*•] /.test(line);

/** Paragraphs and lists. The words appear one after the other, in CSS: --i is the rank of the word. */
export function Answer({ text, lang }: { text: string; lang: Lang }) {
  let rank = 0;
  const words = (part: string) =>
    part.split(/(?<= )/).map((word) => (
      <span key={rank} style={{ "--i": rank++ } as CSSProperties}>
        {word}
      </span>
    ));

  const blocks: string[][] = [];
  for (const line of typeset(text, lang).split("\n").filter(Boolean)) {
    const last = blocks.at(-1);
    if (last && isItem(line) && isItem(last[0])) last.push(line);
    else blocks.push([line]);
  }

  return (
    <div className="text" lang={lang}>
      {blocks.map((lines, i) =>
        isItem(lines[0]) ? (
          <ul key={i}>
            {lines.map((line) => {
              const cut = line.indexOf(":") + 1;
              return (
                <li key={line}>
                  {cut > 0 && <strong>{words(line.slice(2, cut))}</strong>}
                  {words(line.slice(cut || 2))}
                </li>
              );
            })}
          </ul>
        ) : (
          <p key={i}>{words(lines[0])}</p>
        ),
      )}
    </div>
  );
}
