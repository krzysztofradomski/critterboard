import type { Taken } from "@/lib/roughPosition";
import { type CatchEvent, isRepeat, seenOnDay } from "@/lib/streak";

/** One photo of an import: what the model saw in it, and whether the player wants it. */
export type ImportRow = { bugId: string | null; taken: Taken; ticked: boolean };

/**
 * What adding each photo would do, one after the other: `new` species, one seen `again` on another day,
 * the `same` day (or an unknown one) again, which adds nothing, or null for a photo without a bug.
 */
export function importPlan(
	rows: readonly ImportRow[],
	dex: ReadonlySet<string>,
	catchLog: readonly CatchEvent[],
	now = Date.now(),
): ("new" | "again" | "same" | null)[] {
	const caught = new Set(dex);
	const log = [...catchLog];
	return rows.map(({ bugId, taken, ticked }) => {
		if (!bugId) return null;
		const repeat = isRepeat(bugId, caught, log);
		if (repeat && (taken.at === null || seenOnDay(log, bugId, taken.at))) return "same";
		if (ticked) {
			caught.add(bugId);
			log.push({ id: bugId, at: now, takenAt: taken.at, ...(repeat ? { again: true } : {}) });
		}
		return repeat ? "again" : "new";
	});
}
