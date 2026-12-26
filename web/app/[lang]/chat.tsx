"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { HttpError, newConversation, type Lang, type Source } from "../api";
import { Answer, glue } from "./answer";
import portrait from "./portrait.webp";
import { TEXT } from "./text";

type Failure = keyof (typeof TEXT)["fr"]["failures"];
type Exchange = { question: string; text?: string; lang?: Lang; sources?: Source[]; failure?: Failure };

const PAUSE = 450; // ms: the question settles before the answer, even when the answer is instant

export function Chat({ initialLang, firstQuestions }: { initialLang: Lang; firstQuestions: string[] }) {
  const [lang, setLang] = useState(initialLang);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [suggestions, setSuggestions] = useState(firstQuestions);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false); // the conversation reached its last message
  const [conversation] = useState(newConversation);
  const last = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const t = TEXT[lang];

  async function refresh(language: Lang) {
    try {
      setSuggestions(await conversation.suggestions(language));
    } catch {} // the visitor can still type
  }

  useEffect(() => {
    if (!firstQuestions.length) refresh(initialLang); // the API was not ready for the first HTML
  }, []);

  useEffect(() => {
    if (!busy) return;
    last.current?.scrollIntoView();
    // The clicked button is gone: keep keyboard and screen reader users where the answer appears.
    if (document.activeElement === document.body) last.current?.focus({ preventScroll: true });
  }, [busy]);

  async function ask(input: string, before = exchanges) {
    const question = input.trim();
    if (!question || busy) return;
    setBusy(true);
    setDraft("");
    setExchanges([...before, { question }]);
    if (matchMedia("(pointer: coarse)").matches) field.current?.blur(); // free the space of the phone keyboard
    const exchange: Exchange = { question };
    try {
      const [{ events }] = await Promise.all([
        conversation.send(question, lang),
        new Promise((resolve) => setTimeout(resolve, PAUSE)),
      ]);
      for (const event of events) {
        if (event.type === "answer") Object.assign(exchange, { text: event.text, lang: event.lang });
        if (event.type === "sources") exchange.sources = event.items;
        if (event.type === "suggestions") {
          setSuggestions(event.items);
          setOver(!event.items.length);
        }
      }
    } catch (error) {
      exchange.failure = error instanceof HttpError && error.detail === "daily_limit" ? "daily_limit" : "network";
    }
    setExchanges([...before, exchange]);
    setBusy(false);
  }

  function restart() {
    conversation.close().catch(() => {}); // the API forgets it by itself after 30 minutes
    setExchanges([]);
    setOver(false);
    refresh(lang);
    scrollTo({ top: 0 });
  }

  function switchLanguage(event: MouseEvent) {
    event.preventDefault(); // the link works without JavaScript; here, the conversation stays
    const next = t.other.lang;
    setLang(next);
    history.replaceState(null, "", `/${next}`);
    document.documentElement.lang = next;
    document.title = TEXT[next].pageTitle;
    refresh(next);
  }

  const choices = !busy && !over && suggestions.length > 0 && (
    <Choices label={exchanges.length ? t.next : t.pick} questions={suggestions} onPick={ask} />
  );

  return (
    <>
      <a className="skip" href="#question">{t.skip}</a>
      <header>
        <nav>
          <NewTab href={t.home} label={t.newTab} className="home">
            <span className="logo" role="img" aria-label="Florian Palvadeau" />
          </NewTab>
          <a href={`/${t.other.lang}`} hrefLang={t.other.lang} lang={t.other.lang} onClick={switchLanguage}>
            {t.other.label}
            <span className="sr">, {t.other.name}</span>
          </a>
          <NewTab href={t.cv} label={t.newTab}>CV</NewTab>
          <NewTab href={t.contact} label={t.newTab} className="primary">Contact</NewTab>
        </nav>
      </header>

      <main>
        <section className="intro">
          <Image src={portrait} alt="Florian Palvadeau" width={88} height={88} priority />
          <p className="badge">{t.badge}</p>
          <h1>{t.title}</h1>
          <p className="lead">{t.lead}</p>
          {!exchanges.length && choices}
        </section>

        {exchanges.map((exchange, i) => {
          const latest = i === exchanges.length - 1;
          return (
            <section key={i} className="exchange" ref={latest ? last : undefined} tabIndex={-1}>
              <h2>
                <span className="sr">{t.you} </span>
                {glue(exchange.question)}
              </h2>
              <div className="reply" aria-live="polite">
                <p className="author">
                  <Image src={portrait} alt="" width={28} height={28} />
                  Florian <span>{t.ai}</span>
                </p>
                {exchange.text && <Answer text={exchange.text} lang={exchange.lang ?? lang} />}
                {exchange.failure && <p>{t.failures[exchange.failure]}</p>}
                {latest && busy && (
                  <p className="typing">
                    <span className="sr">{t.typing}</span>
                    <i /><i /><i />
                  </p>
                )}
              </div>
              <div className="after" style={{ "--i": exchange.text?.split(" ").length ?? 0 } as CSSProperties}>
                {exchange.sources && <Sources label={t.sources} newTab={t.newTab} items={exchange.sources} />}
                {latest && exchange.failure === "network" && (
                  <button className="button" onClick={() => ask(exchange.question, exchanges.slice(0, -1))}>{t.retry}</button>
                )}
                {latest && over && (
                  <>
                    <p className="over">{t.over}</p>
                    <button className="button" onClick={restart}>{t.restart}</button>
                  </>
                )}
                {latest && choices}
              </div>
            </section>
          );
        })}
      </main>

      <footer>
        <form onSubmit={(event) => { event.preventDefault(); ask(draft); }}>
          <textarea
            id="question"
            ref={field}
            rows={1}
            maxLength={500}
            value={draft}
            placeholder={t.question}
            aria-label={t.question}
            enterKeyHint="send"
            disabled={over}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              ask(draft);
            }}
          />
          <button aria-label={t.send} disabled={busy || !draft.trim()}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M12 19V5m-6 6 6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </form>
        <p>
          {t.note}{" "}
          {exchanges.length > 0 && !busy && !over && <button onClick={restart}>{t.restart}</button>}
        </p>
      </footer>
    </>
  );
}

function NewTab({ href, label, className, children }: { href: string; label: string; className?: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener" className={className}>
      {children}
      <span className="sr"> ({label})</span>
    </a>
  );
}

function Choices({ label, questions, onPick }: { label: string; questions: string[]; onPick: (question: string) => void }) {
  return (
    <div className="choices" role="group" aria-label={label}>
      <p aria-hidden="true">{label}</p>
      {questions.map((question) => (
        <button key={question} onClick={() => onPick(question)}>{glue(question)}</button>
      ))}
    </div>
  );
}

function Sources({ label, newTab, items }: { label: string; newTab: string; items: Source[] }) {
  return (
    <p className="sources">
      {label}{" "}
      {items.slice(0, 3).map(({ id, title, link }) => (
        <span key={id}>{link ? <NewTab href={link} label={newTab}>{title}</NewTab> : title}</span>
      ))}
    </p>
  );
}
