// Client side of the free "Read in Hinglish" button. The heavy lifting (and the remembered translations) live in the
// translate-hinglish edge function; this file only asks it, remembers answers for the session, and keeps the
// employee's English / Hinglish choice so every page they open follows it.

import { useSyncExternalStore } from "react";
import { supabase } from "../../lib/supabase";

const PREF_KEY = "rt_content_lang";
type Lang = "en" | "hinglish";

let lang: Lang = (() => {
  try { return localStorage.getItem(PREF_KEY) === "hinglish" ? "hinglish" : "en"; } catch { return "en"; }
})();
const listeners = new Set<() => void>();

export function setContentLang(next: Lang): void {
  lang = next;
  try { localStorage.setItem(PREF_KEY, next); } catch { /* the choice just won't be remembered */ }
  listeners.forEach((l) => l());
}

export function useContentLang(): Lang {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => lang,
    () => "en" as Lang
  );
}

let availability: Promise<boolean> | null = null;

/** True once the platform owner has switched translation on (the free key is set). Asked once per page load. */
export function isTranslationAvailable(): Promise<boolean> {
  if (!availability) {
    availability = supabase.functions
      .invoke("translate-hinglish", { body: { action: "status" } })
      .then(({ data, error }) => !error && data?.enabled === true)
      .catch(() => false);
  }
  return availability;
}

const memory = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();

/** English HTML in, Hinglish HTML out. Throws an Error with a plain-words message on failure. */
export function translateToHinglish(html: string): Promise<string> {
  const hit = memory.get(html);
  if (hit !== undefined) return Promise.resolve(hit);
  const running = inFlight.get(html);
  if (running) return running;

  const p = supabase.functions
    .invoke("translate-hinglish", { body: { action: "translate", html } })
    .then(async ({ data, error }) => {
      if (error) {
        // the function answers with { error } and a status; surface its sentence if we can read it
        let message = "Translation is not available right now.";
        try {
          const body = await (error as { context?: Response }).context?.json();
          if (body?.error) message = body.error;
        } catch { /* keep the generic sentence */ }
        throw new Error(message);
      }
      const out = typeof data?.html === "string" ? data.html : "";
      if (!out) throw new Error("Translation came back empty.");
      memory.set(html, out);
      return out;
    })
    .finally(() => inFlight.delete(html));
  inFlight.set(html, p);
  return p;
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * A few short plain texts in (a question, its options, its explanation ...), the same number of Hinglish texts out
 * (Devanagari Hindi with the usual English words kept in English). They travel together as one small page, so it is a single
 * request, and each answer is remembered on the server for every later reader. Throws if the answer does not line up.
 */
export async function translateTextsToHinglish(texts: string[]): Promise<string[]> {
  const html = texts.map((t) => `<p>${escapeHtml(t)}</p>`).join("");
  const out = await translateToHinglish(html);
  const doc = new DOMParser().parseFromString(`<div>${out}</div>`, "text/html");
  const parts = Array.from(doc.querySelectorAll("p")).map((p) => (p.textContent ?? "").trim());
  if (parts.length !== texts.length) throw new Error("Translation did not line up.");
  // an empty piece in the answer keeps the English one
  return parts.map((p, i) => p || texts[i]);
}
