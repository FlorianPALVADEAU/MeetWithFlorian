"use client";

import { useRef, useState } from "react";

type Lang = "fr" | "en";
type Event = {
  type: string;
  text?: string;
  items?: { id: string; title: string }[];
  target?: string;
  sourceId?: string;
};
type Exchange = {
  question: string;
  lang: Lang;
  events: Event[];
  raw: string;
  ms: number;
  reopened: boolean;
  error?: string;
};
type Sheet = { turn: number; id: string; title: string; body: string; link: string };

class HttpError extends Error {
  constructor(public status: number, detail: string) {
    super(`HTTP ${status} : ${detail}`);
  }
}

async function call(path: string, init?: RequestInit) {
  const response = await fetch(`/api${path}`, init);
  if (!response.ok) {
    const text = await response.text();
    let detail = text || response.statusText;
    try {
      const json = JSON.parse(text).detail;
      detail = typeof json === "string" ? json : JSON.stringify(json);
    } catch {} // not JSON (e.g. the proxy could not reach the API)
    throw new HttpError(response.status, detail);
  }
  return response;
}

const post = (path: string, body: unknown) =>
  call(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function Page() {
  const [lang, setLang] = useState<Lang>("fr");
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const conversation = useRef<string | null>(null);

  async function openSheet(turn: number, id: string) {
    setError("");
    try {
      const found = await (await call(`/sources/${encodeURIComponent(id)}`)).json();
      setSheet({ ...found, turn });
    } catch (e) {
      setError(`Source ${id} : ${(e as Error).message}`);
    }
  }

  async function send() {
    const question = text.trim();
    if (!question || busy) return;
    setBusy(true);
    setError("");
    const exchange: Exchange = { question, lang, events: [], raw: "", ms: 0, reopened: false };
    const started = performance.now();
    try {
      const start = async () => (await (await post("/conversations", { lang })).json()).id as string;
      const message = () => post(`/conversations/${conversation.current}/messages`, { text: question, lang });
      conversation.current ??= await start();
      const response = await message().catch(async (e) => {
        if (e.status !== 404) throw e; // session expired: open a new one once
        exchange.reopened = true;
        conversation.current = await start();
        return message();
      });
      exchange.raw = (await response.text()).trim();
      exchange.events = exchange.raw.split("\n").map((line) => JSON.parse(line));
      setText("");
    } catch (e) {
      exchange.error = (e as Error).message;
    }
    exchange.ms = Math.round(performance.now() - started);
    setExchanges((all) => [...all, exchange]);
    setBusy(false);
  }

  async function reset() {
    setBusy(true);
    setError("");
    const id = conversation.current;
    conversation.current = null;
    setExchanges([]);
    setSheet(null);
    setText("");
    try {
      if (id) await call(`/conversations/${id}`, { method: "DELETE" });
    } catch (e) {
      setError(`Suppression de la session : ${(e as Error).message}`);
    }
    setBusy(false);
  }

  return (
    <main>
      <header>
        <h1>Console de test</h1>
        <label>
          Langue envoyée{" "}
          <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            <option value="fr">FR</option>
            <option value="en">EN</option>
          </select>
        </label>
        <button onClick={reset} disabled={busy}>Nouvelle conversation</button>
      </header>
      <p>Réponses générées par une IA représentant Florian, qui peut se tromper.</p>

      {exchanges.map((x, i) => {
        const sources = x.events.find((e) => e.type === "sources")?.items ?? [];
        return (
          <section key={i}>
            <p className="question">
              [{x.lang}] {x.question}
            </p>
            {x.events.filter((e) => e.type === "answer").map((e, j) => (
              <p className="answer" key={j}>{e.text}</p>
            ))}
            {x.error && <p role="alert">{x.error}</p>}
            <p>
              Sources :{" "}
              {sources.length === 0 && "aucune"}
              {sources.map((s) => (
                <button key={s.id} onClick={() => openSheet(i, s.id)}>{s.title} ({s.id})</button>
              ))}
            </p>
            {x.events.filter((e) => e.type === "show_evidence").map((e, j) => (
              <p key={j}>show_evidence : target={e.target}, sourceId={e.sourceId}</p>
            ))}
            <p>
              <small>{x.ms} ms{x.reopened && " (session expirée, rouverte)"}</small>
            </p>
            {x.raw && (
              <details>
                <summary>Événements NDJSON bruts</summary>
                <pre>{x.raw}</pre>
              </details>
            )}
            {sheet?.turn === i && (
              <aside aria-label={sheet.title} lang="en">
                <h2>{sheet.title}</h2>
                <p className="answer">{sheet.body}</p>
                {sheet.link && <p><a href={sheet.link}>{sheet.link}</a></p>}
                <button onClick={() => setSheet(null)}>Fermer</button>
              </aside>
            )}
          </section>
        );
      })}

      {busy && <p>En cours…</p>}
      {error && <p role="alert">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Question" aria-label="Question" />
        <button disabled={busy}>Envoyer</button>
      </form>
    </main>
  );
}
