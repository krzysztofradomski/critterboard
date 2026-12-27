import type { Candidate } from "@/ai";
import type { Aim } from "@/ai/scanCrops";
import type { RouteParamMap } from "@/navigation/routes";

/** Sure enough for one answer: at least this confident, and this far ahead of the runner-up. */
const SURE = 0.7;
const LEAD = 0.15;

export type ScanOutcome =
	| { name: "result"; sure: boolean; params: RouteParamMap["result"] }
	| { name: "disambiguate"; params: NonNullable<RouteParamMap["disambiguate"]> }
	| { name: "nomatch"; params: NonNullable<RouteParamMap["nomatch"]> };

/** Which screen a finished scan opens. `minConfidence` is the player's match threshold in percent. */
export function scanOutcome(
	candidates: readonly Candidate[],
	minConfidence: number,
	shot: { photoUri: string | null; aim?: Aim },
): ScanOutcome {
	// Anything under the user's floor can't be added to the Dex at all.
	const floor = minConfidence / 100;
	const viable = candidates.filter((c) => c.confidence >= floor);
	const [top, second] = viable;
	// The model's guesses go along, for "Name it yourself" ("The model thought: …").
	const extras = {
		top3: candidates.slice(0, 3).map((c) => c.bugId),
		top3p: candidates.slice(0, 3).map((c) => c.confidence),
		...(shot.aim ? { aim: shot.aim } : {}),
		...(shot.photoUri ? { photoUri: shot.photoUri } : {}),
	};
	if (!top) return { name: "nomatch", params: extras };
	const sure = top.confidence >= Math.max(SURE, floor) && (!second || top.confidence - second.confidence >= LEAD);
	// One plausible species above the floor, just not a sure one: still a result, with its confidence.
	if (sure || !second) {
		return { name: "result", sure, params: { id: top.bugId, conf: Math.round(top.confidence * 100), ...extras } };
	}
	return {
		name: "disambiguate",
		params: {
			candidates: viable.map((c) => c.bugId),
			confs: viable.map((c) => Math.round(c.confidence * 100)),
			...extras,
		},
	};
}
