export type Lang = "fr" | "en";
export type Source = { id: string; title: string; link: string | null };
export type StreamEvent =
  | { type: "answer"; text: string; lang: Lang }
  | { type: "sources"; items: Source[] }
  | { type: "show_evidence"; target: "medal" | "monitor" | "certificates"; sourceId: string }
  | { type: "suggestions"; items: string[] };

const TIMEOUT = 25_000; // ms: longer than the slowest answer of the API

export class HttpError extends Error {
  constructor(public status: number, public detail: string) {
    super(`HTTP ${status}: ${detail}`);
  }
}

export async function call(path: string, init?: RequestInit) {
  const response = await fetch(`/api${path}`, { signal: AbortSignal.timeout(TIMEOUT), ...init });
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

/** One conversation with the API, opened with the first message. */
export function newConversation() {
  let id: string | null = null;

  async function open(lang: Lang) {
    id = (await (await post("/conversations", { lang })).json()).id;
  }

  return {
    async send(text: string, lang: Lang) {
      const message = () => post(`/conversations/${id}/messages`, { text, lang });
      let reopened = false;
      if (!id) await open(lang);
      const response = await message().catch(async (error) => {
        if (error.status !== 404) throw error;
        reopened = true; // the session expired: open a new one, once
        await open(lang);
        return message();
      });
      const raw = (await response.text()).trim();
      return { raw, reopened, events: raw.split("\n").map((line) => JSON.parse(line) as StreamEvent) };
    },
    /** Questions the visitor can click: the first ones, or the next ones of this conversation. */
    async suggestions(lang: Lang): Promise<string[]> {
      return (await call(`/suggestions?${new URLSearchParams({ lang, ...(id && { conversation: id }) })}`)).json();
    },
    async close() {
      const closed = id;
      id = null;
      if (closed) await call(`/conversations/${closed}`, { method: "DELETE" });
    },
  };
}
