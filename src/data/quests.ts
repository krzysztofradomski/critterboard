import type { BugTrait } from "@/data/bugs";
import type { Rarity } from "@/tokens/pb";
import { PB } from "@/tokens/pb";

type QuestKind = "daily" | "weekly";

/**
 * What does a quest count, within its day or week? Three flavours:
 *
 *   - `trait`    — bump on catching a bug carrying the given trait
 *                  (e.g. q1: pollinator)
 *   - `rarity`   — bump on catching a bug at-or-above the given rarity
 *                  tier (e.g. q3: legendary)
 *   - `streak`   — progress is the current daily streak (q4)
 *
 * Progress is derived from the catch log (`questProgressOf`), never stored.
 * Quests with no entry here are inert.
 */
export type QuestRule = { kind: "trait"; trait: BugTrait } | { kind: "rarity"; rarity: Rarity } | { kind: "streak" };

export const QUEST_RULES: Record<string, QuestRule> = {
	q1: { kind: "trait", trait: "pollinator" },
	q2: { kind: "trait", trait: "beetle" },
	q3: { kind: "rarity", rarity: "legendary" },
	q4: { kind: "streak" },
};

/**
 * Quest definition. The user-facing `label`, dialog `desc`, and tip text
 * all resolve to translation keys derived from `id`:
 *
 *   • label  → `quests.labels.<id>`
 *   • desc   → `quests.details.<id>.desc`
 *   • tip N  → `quests.details.<id>.tip<N>`
 */
export type Quest = {
	id: string;
	progress: number;
	total: number;
	reward: number;
	kind: QuestKind;
};

export const QUESTS: Quest[] = [
	{ id: "q1", progress: 0, total: 3, reward: 75, kind: "daily" },
	{ id: "q2", progress: 0, total: 1, reward: 40, kind: "daily" },
	{ id: "q3", progress: 0, total: 1, reward: 500, kind: "weekly" },
	{ id: "q4", progress: 0, total: 7, reward: 200, kind: "weekly" },
];

/** A collected reward as listed in the "Completed quests" drawer. */
export type CompletedQuest = {
	id: string;
	reward: number;
	kind: QuestKind;
	icon: string;
	completedAt: number;
};

/**
 * Detail-screen metadata. Strings (`desc`, tips) are translation keys.
 * The icon + accent are language-invariant.
 */
export type QuestDetail = {
	icon: string;
	accent: string;
	/** Number of tip strings to read from `quests.details.<id>.tip<N>`. */
	tipCount: number;
};

export const QUEST_DETAILS: Record<string, QuestDetail> = {
	q1: { icon: "🌼", accent: PB.green, tipCount: 2 },
	q2: { icon: "🪲", accent: PB.green, tipCount: 2 },
	q3: { icon: "🌟", accent: PB.purple, tipCount: 2 },
	q4: { icon: "🔥", accent: PB.purple, tipCount: 2 },
};
