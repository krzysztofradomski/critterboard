import { translateFor } from "./translate";
import { DEFAULT_LANG, LANG_META, type LangId } from "./types";

export { hydrateCachedPacks, syncRemotePacks } from "./loader";
export type { LangId } from "./types";
export { DEFAULT_LANG, LANG_META } from "./types";

/**
 * Imperative translator for use outside React (data files, persona
 * helpers, store actions). Pass the current language explicitly — there is
 * no implicit global "current" language here, because that would couple
 * non-React code to the React store.
 */
export function t(lang: LangId, key: string, vars?: Record<string, string | number>): string {
	return translateFor(lang, key, vars);
}

export function isKnownLang(value: string): value is LangId {
	return LANG_META.some((m) => m.id === value);
}

export function coerceLang(value: string | null | undefined): LangId {
	if (value && isKnownLang(value)) return value;
	return DEFAULT_LANG;
}
