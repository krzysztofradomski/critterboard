/**
 * One catch event. `at` is local-device epoch ms so the streak math
 * uses the user's wall-calendar day (a catch at 23:55 and one at
 * 00:05 the next morning are correctly counted as two separate days).
 *
 * `photoUri` (when present) points at a file in the device cache that
 * was captured or picked during the scan that produced this catch. The
 * field is optional: seeded history has none, and platforms where the
 * camera capture failed silently fall back to undefined.
 *
 * `lat` / `lng` (when present) come from `expo-location` at catch time,
 * whenever the OS location permission is granted (private, on-device).
 * Drives the user's pins on the Map screen. Both fields are optional and travel together.
 */
export type CatchEvent = {
	id: string;
	at: number;
	photoUri?: string;
	lat?: number;
	lng?: number;
	/** 'manual': the player named this species themselves ("Name it yourself"). Counts for the
	 * Dex, quests and streak, but is never uploaded and earns no leaderboard XP. */
	source?: "manual";
	/** Only on a photo from the library: when it was taken, null when it doesn't say. `at` is when it was added. */
	takenAt?: number | null;
	/** The model saw a species again that already earned its XP. Counts for quests and the streak, but is
	 * never uploaded. With `takenAt` it comes from an older photo, and counts for its date and place only. */
	again?: true;
};

/** When the bug was seen; null for a library photo without a date. */
export const seenAt = (e: CatchEvent): number | null => (e.takenAt === undefined ? e.at : e.takenAt);

/** Catches that never go online: only the model's first of each species does, and it earns the XP. */
export const staysOnPhone = (e: CatchEvent): boolean => e.source === "manual" || e.again === true;

/** Seen again on an older photo: that day is over, so it can't complete a quest or a streak. */
export const isOldSighting = (e: CatchEvent): boolean => e.again === true && e.takenAt !== undefined;

/** Would a model catch of this species be a repeat? Not when the player only ever named it (no XP yet). */
export function isRepeat(id: string, dex: ReadonlySet<string>, events: ReadonlyArray<CatchEvent>): boolean {
	if (!dex.has(id)) return false;
	const mine = events.filter((e) => e.id === id);
	return mine.length === 0 || mine.some((e) => e.source !== "manual");
}

/**
 * Was this species logged for the day of `at` already, by the day of its photo or the day it was added?
 * An old sighting counts for the day of its photo only, so a real one on the day it was added still can.
 */
export function seenOnDay(events: ReadonlyArray<CatchEvent>, id: string, at: number): boolean {
	const day = dayKey(at);
	return events.some(
		(e) => e.id === id && [seenAt(e), isOldSighting(e) ? null : e.at].some((d) => d !== null && dayKey(d) === day),
	);
}

/** Calendar cell — what the Streak grid renders. */
export type DayCell = {
	/** Days-ago index: 0 is today, 1 is yesterday, etc. */
	daysAgo: number;
	/** Local-day key `YYYY-MM-DD` for debugging. */
	key: string;
	/** Number of catches on this day. */
	count: number;
	/** True if the user caught at least one bug that day. */
	caught: boolean;
	/** True if a banked freeze covered a miss on this day. */
	freeze: boolean;
	/** True for the rightmost cell. */
	isToday: boolean;
};

const MAX_BANKED_FREEZES = 3;
const CATCHES_PER_FREEZE = 7;

// ──────────────────────────────────────────────────────────────────────────
// Local-day bucketing
// ──────────────────────────────────────────────────────────────────────────

/**
 * `YYYY-MM-DD` key in the local timezone. We use this instead of
 * `Math.floor(ms / 86_400_000)` because the latter buckets by UTC and
 * silently shifts the user's "today" by up to ±14 hours depending on
 * where they live.
 */
function dayKey(at: number): string {
	const d = new Date(at);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

function dayKeyOffset(now: number, daysAgo: number): string {
	const d = new Date(now);
	d.setDate(d.getDate() - daysAgo);
	return dayKey(d.getTime());
}

/**
 * Group catch events into a `{ dayKey → count }` map. Days with zero
 * catches don't appear in the map — the calendar grid fills those in.
 */
export function bucketByLocalDay(events: CatchEvent[]): Map<string, number> {
	const out = new Map<string, number>();
	for (const e of events) {
		if (isOldSighting(e)) continue;
		const k = dayKey(e.at);
		out.set(k, (out.get(k) ?? 0) + 1);
	}
	return out;
}

// ──────────────────────────────────────────────────────────────────────────
// Freeze accounting
// ──────────────────────────────────────────────────────────────────────────

/**
 * Replay the catch history chronologically to figure out where freezes
 * were earned, where they were spent (which missed days got saved),
 * and how many are banked right now.
 *
 * Rules:
 *   - Every 7 caught days earns +1 freeze. Bank capped at MAX_BANKED_FREEZES.
 *   - Each missed day immediately spends 1 freeze if the bank > 0.
 *   - A missed day with an empty bank is a real break.
 *
 * The walk only covers the span between the first catch and today
 * (inclusive). Days before the first catch don't exist for streak
 * purposes — no need to penalize the user for not using the app
 * before they installed it.
 */
export type FreezeState = {
	/** dayKeys where a banked freeze covered a missed day. */
	spent: Set<string>;
	/** Currently banked freezes (after replay through today). */
	available: number;
};

export function computeFreezeState(events: CatchEvent[], now: number = Date.now()): FreezeState {
	const buckets = bucketByLocalDay(events);
	if (buckets.size === 0) {
		return { spent: new Set(), available: 0 };
	}

	// Find first catch — that's the start of the walk.
	let firstAt = Infinity;
	for (const e of events) if (e.at < firstAt) firstAt = e.at;

	// Walk from firstKey through today, day by day.
	const todayKey = dayKey(now);
	const spent = new Set<string>();
	let banked = 0;
	let caughtRunForEarn = 0;

	const cursor = new Date(firstAt);
	cursor.setHours(12, 0, 0, 0);
	// Safety cap so a corrupt clock can't loop forever.
	for (let i = 0; i < 10_000; i++) {
		const k = dayKey(cursor.getTime());
		if (buckets.has(k)) {
			caughtRunForEarn += 1;
			if (caughtRunForEarn % CATCHES_PER_FREEZE === 0 && banked < MAX_BANKED_FREEZES) {
				banked += 1;
			}
		} else {
			// Missed day. Spend a freeze if we have one, else break the run.
			if (banked > 0) {
				banked -= 1;
				spent.add(k);
			} else {
				caughtRunForEarn = 0;
			}
		}
		if (k === todayKey) break;
		cursor.setDate(cursor.getDate() + 1);
	}

	return { spent, available: banked };
}

// ──────────────────────────────────────────────────────────────────────────
// Streak math
// ──────────────────────────────────────────────────────────────────────────

/**
 * Days the user has caught at least one bug in a row, ending today
 * OR yesterday. Days protected by a freeze (per `computeFreezeState`)
 * count as if caught. The "yesterday" clause is what makes streaks
 * survive the first part of a day before the user opens the app.
 */
export function currentStreak(events: CatchEvent[], now: number = Date.now()): number {
	const buckets = bucketByLocalDay(events);
	if (buckets.size === 0) return 0;
	return streakFrom(buckets, computeFreezeState(events, now).spent, now);
}

function streakFrom(buckets: Map<string, number>, spent: Set<string>, now: number): number {
	let startOffset = 0;
	const todayCaught = buckets.has(dayKeyOffset(now, 0));
	const ydayCaught = buckets.has(dayKeyOffset(now, 1));
	if (!todayCaught && ydayCaught) startOffset = 1;

	let streak = 0;
	for (let i = startOffset; i < 10_000; i++) {
		const k = dayKeyOffset(now, i);
		if (buckets.has(k) || spent.has(k)) streak += 1;
		else break;
	}
	return streak;
}

/**
 * Longest run of consecutive caught-or-freeze-saved days anywhere in
 * the supplied history. Includes freeze-protected days.
 */
export function bestStreak(events: CatchEvent[], now: number = Date.now()): number {
	const caught = bucketByLocalDay(events);
	if (caught.size === 0) return 0;
	return bestFrom(caught, computeFreezeState(events, now).spent);
}

function bestFrom(caught: Map<string, number>, spent: Set<string>): number {
	// Combine caught + freeze-spent into one sorted day list.
	const days = new Set<string>([...caught.keys(), ...spent]);
	const sorted = Array.from(days).sort();

	let best = 1;
	let run = 1;
	for (let i = 1; i < sorted.length; i++) {
		const prev = new Date(`${sorted[i - 1]}T00:00:00`);
		const cur = new Date(`${sorted[i]}T00:00:00`);
		const diff = Math.round((cur.getTime() - prev.getTime()) / 86_400_000);
		if (diff === 1) {
			run += 1;
			if (run > best) best = run;
		} else {
			run = 1;
		}
	}
	return best;
}

/**
 * Current + best streak, total catches and banked freezes in one pass: the freeze replay walks
 * every day since the first catch, and the streak/best/freeze helpers each ran it on their own.
 */
export function streakSummary(
	events: CatchEvent[],
	now: number = Date.now(),
): { current: number; best: number; total: number; freezes: number } {
	const buckets = bucketByLocalDay(events);
	if (buckets.size === 0) return { current: 0, best: 0, total: events.length, freezes: 0 };
	const { spent, available } = computeFreezeState(events, now);
	return {
		current: streakFrom(buckets, spent, now),
		best: bestFrom(buckets, spent),
		total: events.length,
		freezes: available,
	};
}

/** Local `YYYY-MM-DD` of `now`: a memo dependency so day-based values roll over at midnight. */
export function todayKey(now: number = Date.now()): string {
	return dayKey(now);
}

/** All-time catch count. */
export function totalCatches(events: CatchEvent[]): number {
	return events.length;
}

// ──────────────────────────────────────────────────────────────────────────
// Calendar grid for the Streak screen / Home week strip
// ──────────────────────────────────────────────────────────────────────────

/**
 * Last `days` cells, oldest first, rightmost = today. Drives the 35-day
 * Streak grid AND the 7-day Home week strip — just pass a different
 * `days` count.
 */
export function calendarGrid(events: CatchEvent[], days: number, now: number = Date.now()): DayCell[] {
	const buckets = bucketByLocalDay(events);
	const { spent } = computeFreezeState(events, now);
	const out: DayCell[] = [];
	for (let i = days - 1; i >= 0; i--) {
		const key = dayKeyOffset(now, i);
		const count = buckets.get(key) ?? 0;
		out.push({
			daysAgo: i,
			key,
			count,
			caught: count > 0,
			freeze: spent.has(key),
			isToday: i === 0,
		});
	}
	return out;
}

// ──────────────────────────────────────────────────────────────────────────
// Recent-catch helpers (for Home strip)
// ──────────────────────────────────────────────────────────────────────────

/**
 * Last N **distinct** bug ids by catch time, newest first.
 *
 * "Distinct" because the Home strip is "Recent finds" — re-catching the
 * same bug shouldn't push earlier finds out of the strip.
 */
export function recentBugIds(events: CatchEvent[], n: number): string[] {
	const sorted = [...events].sort((a, b) => b.at - a.at);
	const seen = new Set<string>();
	const out: string[] = [];
	for (const e of sorted) {
		if (seen.has(e.id)) continue;
		seen.add(e.id);
		out.push(e.id);
		if (out.length >= n) break;
	}
	return out;
}

/**
 * Newest-first list of catch events that carry GPS coordinates. The Map
 * screen uses this to render real user catches as pins alongside the
 * synthetic `SIGHTINGS` dataset.
 */
export function geotaggedCatches(events: ReadonlyArray<CatchEvent>): CatchEvent[] {
	const out: CatchEvent[] = [];
	for (const e of events) {
		if (e.lat !== undefined && e.lng !== undefined) out.push(e);
	}
	out.sort((a, b) => b.at - a.at);
	return out;
}

/**
 * Most-recent stored photo URI for a given bug, or undefined if none of
 * the catches for that bug carry a photo (e.g. the seeded history).
 * Used by Dex tile taps to deep-link into Result with the real picture.
 */
export function latestPhotoFor(events: ReadonlyArray<CatchEvent>, bugId: string): string | undefined {
	let bestAt = -Infinity;
	let bestUri: string | undefined;
	for (const e of events) {
		if (e.id !== bugId || !e.photoUri) continue;
		if (e.at > bestAt) {
			bestAt = e.at;
			bestUri = e.photoUri;
		}
	}
	return bestUri;
}
