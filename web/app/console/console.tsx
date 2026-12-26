"use client";

import { useEffect, useState } from "react";
import { call, newConversation, type Lang, type StreamEvent } from "../api";

type Exchange = {
  question: string;
  lang: Lang;
  events: StreamEvent[];
  raw: string;
  ms: number;
  reopened: boolean;
  error?: string;
};
type Sheet = { turn: number; id: string; title: string; body: string; link: string | null };

export default function Console() {
  const [lang, setLang] = useState<Lang>("fr");
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [conversation] = useState(newConversation);

  useEffect(() => {
    let current = true;
    conversation.suggestions(lang)
      .then((items) => current && setSuggestions(items))
      .catch((e) => current && setError(`Suggestions : ${(e as Error).message}`));
    return () => { current = false; };
  }, [lang]);

  async function openSheet(turn: number, id: string) {
    setError("");
    try {
      const found = await (await call(`/sources/${encodeURIComponent(id)}`)).json();
      setSheet({ ...found, turn });
    } catch (e) {
      setError(`Source ${id} : ${(e as Error).message}`);
    }
  }

  async function send(input: string) {
    const question = input.trim();
    if (!question || busy) return;
    setBusy(true);
    setError("");
    const exchange: Exchange = { question, lang, events: [], raw: "", ms: 0, reopened: false };
    const started = performance.now();
    try {
      Object.assign(exchange, await conversation.send(question, lang));
      const next = exchange.events.find((e) => e.type === "suggestions");
      if (next) setSuggestions(next.items);
      setText("");
    } catch (e) {
      exchange.error = (e as Error).message; // the last suggestions stay available
    }
    exchange.ms = Math.round(performance.now() - started);
    setExchanges((all) => [...all, exchange]);
    setBusy(false);
  }

  async function reset() {
    setBusy(true);
    setError("");
    setExchanges([]);
    setSheet(null);
    setText("");
    try {
      await conversation.close();
      setSuggestions(await conversation.suggestions(lang));
    } catch (e) {
      setError(`Nouvelle conversation : ${(e as Error).message}`);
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
      {suggestions.length > 0 && (
        <div className="suggestions" role="group" aria-label="Questions suggérées">
          {suggestions.map((s) => (
            <button key={s} onClick={() => send(s)} disabled={busy}>{s}</button>
          ))}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Question" aria-label="Question" />
        <button disabled={busy}>Envoyer</button>
      </form>
    </main>
  );
}
