import type { Candidate } from "@/ai";
import type { Aim } from "@/ai/scanCrops";
import type { Taken } from "@/lib/roughPosition";
import { widerAnswer } from "@/lib/widerAnswer";
import type { RouteParamMap } from "@/navigation/routes";

/**
 * Sure enough for one answer: at least this confident of the species, or, when no species is, of a wider group.
 * Measured on photos of known and unknown animals, see docs/ml-roadmap.md.
 */
export const SURE = { species: 0.8, group: 0.85 };
/** Species the player chooses from. */
const CHOICES = 3;

export type ScanOutcome =
	| { name: "result"; params: RouteParamMap["result"] }
	| { name: "disambiguate"; params: NonNullable<RouteParamMap["disambiguate"]> }
	| { name: "nomatch"; params: NonNullable<RouteParamMap["nomatch"]> };

/**
 * Which screen a finished scan opens. `scores` is every species the model scored, best first;
 * `minConfidence` is the player's match threshold in percent.
 */
export function scanOutcome(
	scores: readonly Candidate[],
	minConfidence: number,
	shot: { photoUri: string | null; aim?: Aim; taken?: Taken },
): ScanOutcome {
	// Anything under the user's floor can't be added to the Dex at all.
	const floor = minConfidence / 100;
	const candidates = scores.slice(0, CHOICES);
	const viable = candidates.filter((c) => c.confidence >= floor);
	const top = viable[0];
	// The model's guesses go along, for "Name it yourself" ("The model thought: …").
	const extras = {
		top3: candidates.map((c) => c.bugId),
		top3p: candidates.map((c) => c.confidence),
		...(shot.aim ? { aim: shot.aim } : {}),
		...(shot.photoUri ? { photoUri: shot.photoUri } : {}),
		...(shot.taken ? { taken: shot.taken } : {}),
	};
	if (top && top.confidence >= Math.max(SURE.species, floor)) {
		return { name: "result", params: { id: top.bugId, conf: Math.round(top.confidence * 100), sure: true, ...extras } };
	}
	// Not sure of the species: say what is known, such as the family. The player's threshold is only for species.
	const wider = widerAnswer(scores, SURE.group);
	const unsure = { ...extras, ...(wider ? { wider } : {}) };
	if (!top) return { name: "nomatch", params: unsure };
	// Not even a single plausible species is taken for granted: the player confirms it.
	return {
		name: "disambiguate",
		params: {
			candidates: viable.map((c) => c.bugId),
			confs: viable.map((c) => Math.round(c.confidence * 100)),
			...unsure,
		},
	};
}
