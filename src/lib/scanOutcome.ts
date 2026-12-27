import type { Candidate } from "@/ai";
import type { Aim } from "@/ai/scanCrops";
import { widerAnswer } from "@/lib/widerAnswer";
import type { RouteParamMap } from "@/navigation/routes";

/**
 * Sure enough for one answer: at least this confident, and this far ahead of the runner-up.
 * Crops around a tap and the automatic search are sure in different ways, so each has its own.
 * Measured on fresh photos of known and unknown animals, see docs/ml-roadmap.md.
 */
const SURE = { tap: 0.85, search: 0.8 };
const LEAD = 0.15;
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
	shot: { photoUri: string | null; aim?: Aim },
): ScanOutcome {
	// Anything under the user's floor can't be added to the Dex at all.
	const floor = minConfidence / 100;
	const candidates = scores.slice(0, CHOICES);
	const viable = candidates.filter((c) => c.confidence >= floor);
	const [top, second] = viable;
	// The model's guesses go along, for "Name it yourself" ("The model thought: …").
	const extras = {
		top3: candidates.map((c) => c.bugId),
		top3p: candidates.map((c) => c.confidence),
		...(shot.aim ? { aim: shot.aim } : {}),
		...(shot.photoUri ? { photoUri: shot.photoUri } : {}),
	};
	const cutoff = shot.aim?.tap ? SURE.tap : SURE.search;
	const sure =
		top && top.confidence >= Math.max(cutoff, floor) && (!second || top.confidence - second.confidence >= LEAD);
	if (sure) {
		return { name: "result", params: { id: top.bugId, conf: Math.round(top.confidence * 100), sure, ...extras } };
	}
	// Not sure of the species: say what is known, such as the family. The player's threshold is only for species.
	const wider = widerAnswer(scores, cutoff);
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
