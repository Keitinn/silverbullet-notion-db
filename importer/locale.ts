import { messages } from "./messages.generated.ts";
import type { Syscall } from "./write-plan.ts";

export type Language = "en" | "ja";
type Key = keyof typeof messages.en;
type Values = Record<string, string | number>;

export function translator(language: Language) {
  const labels = language === "ja" ? {...messages.en, ...messages.ja} : messages.en;
  return (key: Key, values: Values = {}) =>
    labels[key].replace(/\{(\w+)\}/g, (placeholder, name) =>
      Object.hasOwn(values, name) ? String(values[name]) : placeholder);
}

export async function panelLanguage(call: Syscall): Promise<Language> {
  // Only trust a literal language code; no iframe access to the host document.
  try {
    const explicit = await call("config.get", "notionDB.language", "auto");
    if (explicit === "ja" || explicit === "en") return explicit;
  } catch { /* Older hosts may not expose configuration here. */ }
  try {
    const replies = await call("event.dispatch", "notionDB:language", {});
    if (Array.isArray(replies)) {
      const lang = replies.find(x => x === "ja" || x === "en");
      if (lang) return lang;
    }
  } catch { /* Importer may be installed without the library. */ }
  return "en";
}

// Encode only static messages, never record data, into markup or script.
export function panelScriptMessages(language: Language) {
  const labels = language === "ja" ? {...messages.en, ...messages.ja} : messages.en;
  return JSON.stringify(labels).replaceAll("<", "\\u003c");
}
