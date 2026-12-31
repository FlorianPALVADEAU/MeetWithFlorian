"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { Component, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { HttpError, newConversation, type Lang, type Source } from "../api";
import { Answer, glue } from "./answer";
import { CERTIFICATES, GITHUB, LINKS, PHOTOS } from "./evidence";
import portrait from "./portrait.webp";
import { type Speech, type Target, WORD } from "./scene/play";
import { TEXT } from "./text";

type Failure = keyof (typeof TEXT)["fr"]["failures"];
type Exchange = { question: string; text?: string; lang?: Lang; sources?: Source[]; failure?: Failure; target?: Target };

// Loaded after the page, and only in the browser: the conversation never waits for the 3D scene.
const Stage = dynamic(() => import("./scene/stage"), { ssr: false });

const KEYBOARD = 120; // pixels: a browser bar is lower than this, a phone keyboard is higher
const SWIPE = 30; // pixels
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
  const title = useRef<HTMLHeadingElement>(null);
  const privacy = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const pins = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const sent = useRef(false); // a question left while the phone keyboard was open
  const swipe = useRef(0);
  const [tall, setTall] = useState(false); // on a phone, the conversation covers most of the scene
  const [ready, setReady] = useState(false); // the 3D scene is on screen
  const [flat, setFlat] = useState(false); // this browser cannot draw the scene
  const t = TEXT[lang];

  const latest = exchanges.at(-1);
  const speech = useMemo<Speech | undefined>(
    () => latest?.text ? { text: latest.text, target: latest.target, title: latest.sources?.[0]?.title } : undefined,
    [latest],
  );

  async function refresh(language: Lang) {
    try {
      setSuggestions(await conversation.suggestions(language));
      return true;
    } catch {
      return false; // the visitor can still type
    }
  }

  useEffect(() => {
    if (firstQuestions.length) return;
    // The API was not ready for the first HTML: ask again, and once more a little later.
    let late: ReturnType<typeof setTimeout>;
    refresh(initialLang).then((done) => { if (!done) late = setTimeout(() => refresh(initialLang), 3000); });
    return () => clearTimeout(late);
  }, []);

  // Says in the page whether something is hidden above or below: CSS shows the fades and the arrow.
  const measure = () => {
    if (!scroller.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scroller.current;
    const { dataset } = scroller.current.parentElement!;
    dataset.above = String(scrollTop > 8);
    dataset.below = String(scrollHeight - clientHeight - scrollTop > 24);
  };
  useEffect(() => {
    const observer = new ResizeObserver(() => requestAnimationFrame(measure));
    observer.observe(scroller.current!);
    for (const child of scroller.current!.children) observer.observe(child);
    return () => observer.disconnect();
  }, [exchanges]);

  // The question goes to the top, its answer has the space below. Only the conversation scrolls, never the page.
  const showLast = () => scroller.current!.scrollTo({ top: last.current?.offsetTop ?? 0 });

  // A phone keyboard covers the page, and iOS then pushes the page up. Keep the page in the part that stays visible.
  useEffect(() => {
    const visible = window.visualViewport;
    if (!visible) return;
    const fit = () => {
      if (visible.scale > 1.01) return; // the visitor zooms: not a keyboard
      const { style, dataset } = page.current!;
      const open = document.activeElement === field.current && document.documentElement.clientHeight - visible.height > KEYBOARD;
      if (open) {
        dataset.keyboard = "true";
        style.setProperty("--top", `${visible.offsetTop}px`);
        style.setProperty("--height", `${visible.height}px`);
        page.current!.scrollTop = 0;
      } else if (dataset.keyboard) {
        delete dataset.keyboard;
        scrollTo(0, 0);
        if (sent.current) showLast(); // the conversation had no height when the question left
        sent.current = false;
      }
    };
    visible.addEventListener("resize", fit);
    visible.addEventListener("scroll", fit);
    return () => { visible.removeEventListener("resize", fit); visible.removeEventListener("scroll", fit); };
  }, []);

  useEffect(() => {
    if (exchanges.length) showLast();
    if (!busy) return;
    // The clicked button is hidden: keep keyboard and screen reader users where the answer appears.
    if (document.activeElement !== field.current) last.current?.focus({ preventScroll: true });
  }, [busy]);

  async function ask(input: string, before = exchanges) {
    const question = input.trim();
    if (!question || busy) return;
    setBusy(true);
    setDraft("");
    setExchanges([...before, { question }]);
    sent.current = page.current!.dataset.keyboard === "true";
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
        if (event.type === "show_evidence") exchange.target = event.target;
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
    setTall(false);
    refresh(lang);
    title.current?.focus(); // the button is gone: start again from the title, which is read aloud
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
    <div className="page" ref={page} data-tall={tall || undefined} data-ready={ready || undefined} data-flat={flat || undefined} data-open={exchanges.length > 0 || undefined}>
      <a className="skip" href="#question">{t.skip}</a>
      <div className="stage" aria-hidden="true">
        <Guard onError={() => { setReady(false); setFlat(true); }}>
          <Stage
            view={view}
            pins={pins}
            thinking={busy}
            speech={speech}
            onPick={(target) => { if (!over) ask(t.objects[target].question); }}
            onReady={() => setReady(true)}
          />
        </Guard>
      </div>
      <header>
        <nav>
          {/* In the bar on a wide screen, behind the menu button on a phone. */}
          <div className="links" id="menu" popover="auto">
          <NewTab href={t.home} label={t.newTab} className="home">
            <span className="logo" role="img" aria-label="Florian Palvadeau" />
          </NewTab>
          <a href={`/${t.other.lang}`} hrefLang={t.other.lang} lang={t.other.lang} onClick={switchLanguage}>
            {t.other.label}
            <span className="sr">, {t.other.name}</span>
          </a>
          <NewTab href={GITHUB} label={t.newTab} className="icon">
            <svg viewBox="0 0 24 24" width="20" height="20" role="img" aria-label="GitHub">
              <path fill="currentColor" d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.26-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.39.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85V21c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
            </svg>
          </NewTab>
          <NewTab href={t.cv} label={t.newTab}>CV</NewTab>
          </div>
          <button className="menu" popoverTarget="menu" aria-label={t.menu}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M4 8h16M4 16h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <NewTab href={t.contact} label={t.newTab} className="primary">Contact</NewTab>
        </nav>
      </header>

      <div className="view" ref={view}>
        <Image src={portrait} alt="Florian Palvadeau" width={144} height={144} priority />
      </div>
      <div className="panel" style={{ "--word": `${WORD}ms` } as CSSProperties}>
      <div
        className="who"
        onTouchStart={(event) => { swipe.current = event.touches[0].clientY; }}
        onTouchEnd={(event) => {
          const move = event.changedTouches[0].clientY - swipe.current;
          if (exchanges.length && Math.abs(move) > SWIPE) setTall(move < 0);
        }}
      >
        <Image src={portrait} alt="" width={40} height={40} />
        <p>
          <strong>Florian</strong> <span className="ai">{t.ai}</span>
          <span className="badge">{t.badge}</span>
        </p>
        {exchanges.length > 0 && !busy && !over && (
          <button className="restart" onClick={restart}>
            <span>{t.restart}</span>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M4 5v5h5M4.6 10A8 8 0 1 1 4 13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        {exchanges.length > 0 && (
          <button className="enlarge" aria-label={t.enlarge} aria-expanded={tall} onClick={() => setTall(!tall)}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="m6 15 6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>
      <main ref={scroller} onScroll={measure}>
        <section className="intro">
          <h1 ref={title} tabIndex={-1}>{t.title}</h1>
          <p className="lead">{t.lead}</p>
          {!exchanges.length && choices}
        </section>

        {exchanges.map((exchange, i) => {
          const latest = i === exchanges.length - 1;
          return (
            <section key={i} className="exchange" ref={latest ? last : undefined} tabIndex={-1}>
              <h2 lang={exchange.lang}>
                <span className="sr">{t.you} </span>
                {glue(exchange.question)}
              </h2>
              <div className="reply" aria-live="polite">
                <span className="sr">Florian : </span>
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
                <Evidence exchange={exchange} earlier={exchanges.slice(0, i)} lang={lang} />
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

      {/* For the eyes and the thumb only: the keyboard and screen readers already move through the text. */}
      <button className="more" tabIndex={-1} aria-hidden="true" onClick={() => scroller.current!.scrollBy({ top: scroller.current!.clientHeight * 0.8 })}>
        <svg viewBox="0 0 24 24" width="18" height="18">
          <path d="M12 5v14m-6-6 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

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
          {t.note} <button onClick={() => privacy.current!.showModal()}>{t.privacy.title}</button>
        </p>
      </footer>
      </div>

      {ready && (
        <div className="pins" ref={pins} role="group" aria-label={t.desk}>
          {(Object.keys(t.objects) as Target[]).map((target) => (
            <button key={target} data-target={target} disabled={busy || over} onClick={() => ask(t.objects[target].question)}>
              {t.objects[target].label}
            </button>
          ))}
        </div>
      )}

      <dialog ref={privacy} aria-labelledby="privacy" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <div>
          <h2 id="privacy">{t.privacy.title}</h2>
          {t.privacy.text.map((line) => <p key={line}>{glue(line)}</p>)}
          <p><NewTab href={t.contact} label={t.newTab}>{t.privacy.contact}</NewTab></p>
          <h2>{t.credits.title}</h2>
          <p>
            <NewTab href="https://commons.wikimedia.org/wiki/File:Jet_d%27eau_-_Mont_Blanc.jpg" label={t.newTab}>{t.credits.view}</NewTab>
            , lilo9948, <NewTab href="https://creativecommons.org/licenses/by-sa/4.0/" label={t.newTab}>CC BY-SA 4.0</NewTab>, {t.credits.changed}.
            {" "}{glue(t.credits.furniture)}{" "}<NewTab href="https://polyhaven.com" label={t.newTab}>Poly Haven</NewTab>, CC0.
          </p>
          <form method="dialog"><button className="button">{t.privacy.close}</button></form>
        </div>
      </dialog>
    </div>
  );
}

/** Without WebGL the page keeps the portrait, and the conversation still works. */
class Guard extends Component<{ children: ReactNode; onError: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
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
      {questions.map((question) => (
        <button key={question} onClick={() => onPick(question)}>{glue(question)}</button>
      ))}
    </div>
  );
}

/** What can be seen or checked. The photo and the link of a subject come once, the first time he talks about it. */
function Evidence({ exchange, earlier, lang }: { exchange: Exchange; earlier: Exchange[]; lang: Lang }) {
  const t = TEXT[lang];
  const source = exchange.sources?.[0];
  if (!source) return null;
  const { id, link } = source;
  const first = !earlier.some((other) => other.sources?.[0]?.id === id);
  const photo = first && PHOTOS[id];
  return (
    <>
      {photo && <Image className="photo" src={photo.src} alt={photo.alt[lang]} width={photo.width} height={photo.height} sizes="(min-width: 60rem) 28rem, 90vw" />}
      {first && link && LINKS[id] && <p className="link"><NewTab href={link} label={t.newTab}>{LINKS[id][lang]}</NewTab></p>}
      {id === "certifications" && (
        <ul className="certificates">
          {CERTIFICATES.map(({ name, href, code }) => (
            <li key={name}>
              <NewTab href={href} label={t.newTab}>{t.verify} {name}</NewTab>
              {code && <> ({t.code} <code>{code}</code>)</>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
