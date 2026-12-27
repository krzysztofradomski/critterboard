import { useMemo } from "react";

import { allBugs, findBug } from "@/data/bugs";
import { LEADERS } from "@/data/leaderboard";
import { QUESTS } from "@/data/quests";
import { useBugs } from "@/lib/useBugs";
import { useAppStore } from "@/store/useAppStore";

/**
 * Progression model.
 *
 * Cumulative XP required to *enter* level `L` is `300 × (L - 1)^1.7`,
 * rounded to the nearest 10:
 *
 *   Level 2 →     300 XP   (about three catches)
 *   Level 3 →     970 XP
 *   Level 5 →   3,170 XP
 *   Level 10 → 12,570 XP
 *   Level 30 → ~92,000 XP  (a pack's full ~115k XP lands near level 34)
 *
 * An average catch is worth ~115 XP (most of the 1,000 species are rare or
 * epic), so the old `(L-1)² × 100` curve gave level 2 for a single catch
 * and level 34 for a full dex. This one makes the first level-up a small
 * goal and keeps later levels a long chase.
 *
 * All values are derived — never persisted — so changing the curve
 * later is a one-file patch.
 */
const BASE_XP = 300;
const EXPONENT = 1.7;

/** Cumulative XP needed to reach `level` (level 1 needs none). */
export function xpToReach(level: number): number {
	if (level <= 1) return 0;
	return Math.round((BASE_XP * (level - 1) ** EXPONENT) / 10) * 10;
}

export type LevelInfo = {
	/** Current level, 1-indexed. */
	level: number;
	/** Cumulative XP earned. */
	xp: number;
	/** XP earned within the current level (`xp - prevAt`). */
	into: number;
	/** XP span between this level's floor and the next. */
	span: number;
	/** Absolute cumulative XP required to reach `level + 1`. */
	nextAt: number;
};

/**
 * Pure: sum of `xp` over every bug whose id is in the supplied dex.
 * Unknown ids are silently skipped — the dex Set is the source of
 * truth, but the species registry is what knows how much XP each id is worth.
 */
/**
 * Dex species that earn XP: all but those only ever named by the player ("Name it yourself"),
 * so the local level matches the server's, which only sees model catches. A species in the Dex
 * with no catch log entry (older data) still counts.
 */
export function scoredSpecies(
	dex: Iterable<string>,
	catchLog: ReadonlyArray<{ id: string; source?: "manual" }>,
): Set<string> {
	const seen = new Set<string>();
	const byModel = new Set<string>();
	for (const c of catchLog) {
		seen.add(c.id);
		if (c.source !== "manual") byModel.add(c.id);
	}
	const out = new Set<string>();
	for (const id of dex) if (!seen.has(id) || byModel.has(id)) out.add(id);
	return out;
}

export function xpFromDex(dex: Iterable<string>): number {
	let total = 0;
	for (const id of dex) {
		const b = findBug(id);
		if (b) total += b.xp;
	}
	return total;
}

/**
 * Pure: sum of the rewards of every claim, so a daily quest claimed on two days counts twice.
 * Stacks with `xpFromDex`. Unknown ids (a quest since removed) are silently skipped.
 */
export function xpFromClaimedQuests(claims: ReadonlyArray<{ id: string }>): number {
	let total = 0;
	for (const { id } of claims) total += QUESTS.find((q) => q.id === id)?.reward ?? 0;
	return total;
}

/**
 * Total XP awarded if every known species (bundled + installed packs) were
 * caught — the theoretical ceiling. A function, not a constant, because
 * region packs add species after startup.
 */
export function maxXp(): number {
	return allBugs().reduce((sum, b) => sum + b.xp, 0);
}

/**
 * Pure: derive level + progress from an XP total. Stable across
 * renders, safe to call from store actions, no React imports.
 */
export function levelFromXp(xp: number): LevelInfo {
	const safe = Math.max(0, Math.floor(xp));
	// Invert the curve for a first guess, then settle on the exact threshold (rounding can nudge it by one).
	let level = Math.max(1, Math.floor((safe / BASE_XP) ** (1 / EXPONENT)) + 1);
	while (xpToReach(level) > safe) level -= 1;
	while (xpToReach(level + 1) <= safe) level += 1;
	const prevAt = xpToReach(level);
	const nextAt = xpToReach(level + 1);
	return {
		level,
		xp: safe,
		into: safe - prevAt,
		span: nextAt - prevAt,
		nextAt,
	};
}

/**
 * Format an XP count for the chunky pill displays:
 *
 *   xp <   1_000  → "342"
 *   xp <  10_000  → "1.2k"
 *   xp < 100_000  → "24.6k"
 *   xp ≥ 100_000  → "120k"
 *
 * The locale-aware decimal separator is deliberately *not* used here —
 * the design treats these numbers as iconography, not as currency.
 */
export function formatXp(xp: number): string {
	if (xp < 1000) return String(Math.floor(xp));
	if (xp < 10_000) return `${(xp / 1000).toFixed(1)}k`;
	if (xp < 100_000) return `${(xp / 1000).toFixed(1)}k`;
	return `${Math.floor(xp / 1000)}k`;
}

// ──────────────────────────────────────────────────────────────────────────
// React selectors
// ──────────────────────────────────────────────────────────────────────────

/**
 * The XP total. Re-renders on a catch or a claimed reward, and when a pack's species are read.
 */
export function useXp(): number {
	const dex = useAppStore((s) => s.dex);
	const catchLog = useAppStore((s) => s.catchLog);
	const claimed = useAppStore((s) => s.questClaims);
	const bugs = useBugs();
	// biome-ignore lint/correctness/useExhaustiveDependencies: `bugs` counts pack species once their pack is read.
	return useMemo(
		() => xpFromDex(scoredSpecies(dex, catchLog)) + xpFromClaimedQuests(claimed),
		[dex, catchLog, claimed, bugs],
	);
}

export function useLevel(): LevelInfo {
	const xp = useXp();
	return useMemo(() => levelFromXp(xp), [xp]);
}

/**
 * Synthetic global rank — how many roster trainers currently have *more*
 * XP than the user, +1. Lets the Home and Leaderboard screens show an
 * actually-correct rank instead of the hard-coded "#6" the prototype shipped.
 *
 * The `LEADERS` roster is still synthetic seed data — when a real backend
 * arrives, this function gets pointed at a paginated leaderboard query and
 * the rest of the app doesn't change.
 */
export function rankFromXp(xp: number): number {
	let rank = 1;
	for (const row of LEADERS) {
		if (row.self) continue;
		if (row.xp > xp) rank += 1;
	}
	return rank;
}

/** The user's rank, or `null` while there is nobody to rank against (no peers yet). */
export function useRank(): number | null {
	const xp = useXp();
	return useMemo(() => (LEADERS.some((r) => !r.self) ? rankFromXp(xp) : null), [xp]);
}
