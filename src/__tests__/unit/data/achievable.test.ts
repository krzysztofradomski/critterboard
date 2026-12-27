import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { BADGES } from "@/data/badges";
import { type Bug, mergeBugs } from "@/data/bugs";
import { QUEST_RULES, QUESTS } from "@/data/quests";
import { REGIONS } from "@/data/regions";
import { isBadgeUnlocked } from "@/lib/badges";
import { catchSatisfiesRule } from "@/lib/quests";

/** Badges earned by which species are in the Dex, not by when or how often. */
const SPECIES_BADGES = BADGES.filter((b) => ["b4", "b8", "b9", "b10", "b11", "b12", "b17"].includes(b.id));

/** Regions still planned have no pack yet. */
const PACKS = REGIONS.map((r) => r.id).filter((id) => existsSync(`packs/${id}.json`));

describe.each(PACKS)("with only the species of region %s", (region) => {
	const { bugs } = JSON.parse(readFileSync(`packs/${region}.json`, "utf8")) as { bugs: Bug[] };
	mergeBugs(bugs);
	const ids = bugs.map((b) => b.id);

	it("every quest can be finished", () => {
		for (const q of QUESTS) {
			const rule = QUEST_RULES[q.id]!;
			if (rule.kind !== "streak")
				expect(
					ids.some((id) => catchSatisfiesRule(rule, id)),
					q.id,
				).toBe(true);
		}
	});

	it("every badge for species can be earned", () => {
		for (const b of SPECIES_BADGES) expect(isBadgeUnlocked(b.id, [], new Set(ids)), b.id).toBe(true);
	});
});
