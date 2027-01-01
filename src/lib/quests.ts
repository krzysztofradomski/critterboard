import { findBug } from "@/data/bugs";
import { QUEST_RULES, QUESTS, type Quest, type QuestRule } from "@/data/quests";
import { type CatchEvent, currentStreak, isOldSighting } from "@/lib/streak";
import type { Rarity } from "@/tokens/pb";

/** Ordered weakest → strongest. Used by the rarity rule. */
const RARITY_ORDER: ReadonlyArray<Rarity> = ["common", "uncommon", "rare", "epic", "legendary"];

export function rarityIndex(r: Rarity): number {
	return RARITY_ORDER.indexOf(r);
}

/** Does this catch count toward a quest with this rule? Pure; no React, no store access. */
export function catchSatisfiesRule(rule: QuestRule, bugId: string): boolean {
	const bug = findBug(bugId);
	if (!bug) return false;
	if (rule.kind === "trait") return bug.traits.includes(rule.trait);
	if (rule.kind === "rarity") {
		return rarityIndex(bug.rarity) >= rarityIndex(rule.rarity);
	}
	// 'streak' rules don't fire on individual catches — they're derived.
	return false;
}

/** Start of the period a quest is counted in: today, or this week (from Monday). Local time. */
export function periodStart(kind: Quest["kind"], now: number = Date.now()): number {
	const d = new Date(now);
	d.setHours(0, 0, 0, 0);
	if (kind === "weekly") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
	return d.getTime();
}

/** Progress in the current day or week, read from the catch log, so it resets by itself. */
export function questProgressOf(quest: Quest, catchLog: CatchEvent[], now: number = Date.now()): number {
	const rule = QUEST_RULES[quest.id];
	if (!rule) return 0;
	if (rule.kind === "streak") return Math.min(quest.total, currentStreak(catchLog, now));
	const start = periodStart(quest.kind, now);
	let n = 0;
	for (const c of catchLog) if (c.at >= start && !isOldSighting(c) && catchSatisfiesRule(rule, c.id)) n += 1;
	return Math.min(quest.total, n);
}

// ──────────────────────────────────────────────────────────────────────────
// Claims
// ──────────────────────────────────────────────────────────────────────────

/** One collected reward. A quest can be claimed once per day or week, so ids repeat over time. */
export type QuestClaim = { id: string; at: number };

/** `unready`: target not reached; `claimable`: reached; `claimed`: collected in this period. */
export type ClaimState = "unready" | "claimable" | "claimed";

export function claimStateOf(
	quest: Pick<Quest, "id" | "kind" | "progress" | "total">,
	claims: ReadonlyArray<QuestClaim>,
	now: number = Date.now(),
): ClaimState {
	const start = periodStart(quest.kind, now);
	if (claims.some((c) => c.id === quest.id && c.at >= start)) return "claimed";
	return quest.progress >= quest.total ? "claimable" : "unready";
}

/**
 * Claims from the records kept before quests reset, one entry per quest. A quest that was finished
 * but not collected counts as collected: its catches are in the past, so it could never be claimed now.
 */
export function claimsFromMaps(completedAt: Record<string, number>, claimedAt: Record<string, number>): QuestClaim[] {
	return Object.entries({ ...completedAt, ...claimedAt }).map(([id, at]) => ({ id, at }));
}

/** `a` plus the claims in `b` for quests and periods not claimed yet, each counted once. */
export function mergeClaims(a: ReadonlyArray<QuestClaim>, b: ReadonlyArray<QuestClaim>): QuestClaim[] {
	const period = (c: QuestClaim) => {
		const kind = QUESTS.find((q) => q.id === c.id)?.kind ?? "daily";
		return `${c.id}:${periodStart(kind, c.at)}`;
	};
	const seen = new Set(a.map(period));
	const added = b.filter((c) => {
		const p = period(c);
		if (seen.has(p)) return false;
		seen.add(p);
		return true;
	});
	return [...a, ...added];
}
