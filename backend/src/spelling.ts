import nspell from "nspell";
import { body, json } from "./http.ts";

const dictionaries = {
  en: () => import("dictionary-en"),
  de: () => import("dictionary-de"),
  es: () => import("dictionary-es"),
};
type Locale = keyof typeof dictionaries;
const checkers = new Map<Locale, Promise<ReturnType<typeof nspell>>>();

export async function handleSuggestions(req: Request, url: URL) {
  if (url.pathname !== "/api/spelling/suggestions" || req.method !== "POST") return;
  const { word, locale } = await body<{ word?: string; locale?: string }>(req);
  if (typeof word !== "string" || word.length > 50 || (locale !== "en" && locale !== "de" && locale !== "es")) {
    return json({ error: "Word and language required" }, 400);
  }
  const typed = word.normalize("NFC").trim().replaceAll("’", "'");
  if (!/^\p{L}[\p{L}\p{M}'-]*$/u.test(typed)) return json({ error: "Enter one word" }, 400);
  let checker = checkers.get(locale);
  if (!checker) {
    checker = dictionaries[locale]().then(({ default: { aff, dic } }) =>
      nspell(Buffer.from(aff), Buffer.from(dic)),
    ).catch(error => {
      checkers.delete(locale);
      throw error;
    });
    checkers.set(locale, checker);
  }
  const spelling = await checker;
  return json({ suggestions: [...new Set(spelling.suggest(typed))].slice(0, 5), correct: spelling.correct(typed) });
}
