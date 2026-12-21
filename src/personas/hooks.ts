import { useMemo } from "react";

import { useAppStore } from "@/store/useAppStore";

import { getPersona, type Persona, type PersonaId } from "./index";

/**
 * React hook returning a fully-localized `Persona` object for the given
 * id, re-derived when the active language changes. Use this from any
 * screen or component that renders persona-flavoured copy.
 */
export function usePersona(id: PersonaId): Persona {
	const lang = useAppStore((s) => s.language);
	return useMemo(() => getPersona(lang, id), [lang, id]);
}
