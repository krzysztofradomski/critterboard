import { describe, expect, it } from "vitest";
import { QUEST_RULES, QUESTS } from "@/data/quests";
import {
	catchSatisfiesRule,
	claimStateOf,
	claimsFromMaps,
	mergeClaims,
	periodStart,
	questProgressOf,
	rarityIndex,
} from "@/lib/quests";

describe("rarityIndex", () => {
	it("common is the lowest (0)", () => {
		expect(rarityIndex("common")).toBe(0);
	});

	it("legendary is the highest (4)", () => {
		expect(rarityIndex("legendary")).toBe(4);
	});

	it("ordering: common < uncommon < rare < epic < legendary", () => {
		expect(rarityIndex("common")).toBeLessThan(rarityIndex("uncommon"));
		expect(rarityIndex("uncommon")).toBeLessThan(rarityIndex("rare"));
		expect(rarityIndex("rare")).toBeLessThan(rarityIndex("epic"));
		expect(rarityIndex("epic")).toBeLessThan(rarityIndex("legendary"));
	});
});

describe("catchSatisfiesRule (U-Q-*)", () => {
	it("trait rule matches a bug with the correct trait", () => {
		// q1: pollinator; hcat (Honey Bee) is a pollinator
		const rule = QUEST_RULES.q1!;
		expect(catchSatisfiesRule(rule, "hcat")).toBe(true);
	});

	it("trait rule does not match a bug without the trait", () => {
		// q2: beetle; hcat is not a beetle
		const rule = QUEST_RULES.q2!;
		expect(catchSatisfiesRule(rule, "hcat")).toBe(false);
	});

	it("bug with multiple traits satisfies multiple rules", () => {
		// lady (Seven-spot Ladybird) has traits: beetle + pollinator
		const pollinatorRule = QUEST_RULES.q1!;
		const beetleRule = QUEST_RULES.q2!;
		expect(catchSatisfiesRule(pollinatorRule, "lady")).toBe(true);
		expect(catchSatisfiesRule(beetleRule, "lady")).toBe(true);
	});

	it("U-Q-06: rarity rule only matches bugs at-or-above the required rarity", () => {
		// q3: epic; stag is only rare — should NOT satisfy
		const rule = QUEST_RULES.q3!;
		expect(catchSatisfiesRule(rule, "stag")).toBe(false);
	});

	it("streak rule never satisfies on individual catch", () => {
		// q4: streak; no individual catch can satisfy this
		const rule = QUEST_RULES.q4!;
		expect(catchSatisfiesRule(rule, "hcat")).toBe(false);
	});

	it("returns false for an unknown bug id", () => {
		const rule = QUEST_RULES.q1!;
		expect(catchSatisfiesRule(rule, "does-not-exist")).toBe(false);
	});
});

const at = (iso: string) => new Date(iso).getTime(); // local time
const quest = (id: string) => QUESTS.find((q) => q.id === id)!;
const WED = at("2026-07-15T12:00"); // a Wednesday
const caught = (id: string, iso: string) => ({ id, at: at(iso) });

describe("questProgressOf (U-Q-*)", () => {
	it("U-Q-01: no catches, no progress", () => {
		for (const q of QUESTS) expect(questProgressOf(q, [], WED)).toBe(0);
	});

	it("U-Q-02, U-Q-03: counts matching catches only, up to the target", () => {
		const log = [caught("hcat", "2026-07-15T08:00"), caught("lady", "2026-07-15T09:00")]; // pollinator, pollinator + beetle
		expect(questProgressOf(quest("q1"), log, WED)).toBe(2);
		expect(questProgressOf(quest("q2"), log, WED)).toBe(1);
		expect(questProgressOf(quest("q2"), [...log, caught("lady", "2026-07-15T10:00")], WED)).toBe(1);
	});

	it("counts a species seen again today, but not one from an old photo added today", () => {
		const today = new Date("2026-07-15T09:00").getTime();
		const again = { id: "lady", at: today, again: true as const };
		expect(questProgressOf(quest("q2"), [again], WED)).toBe(1);
		expect(questProgressOf(quest("q2"), [{ ...again, takenAt: today - 30 * 86_400_000 }], WED)).toBe(0);
	});

	it("U-Q-04: a daily quest counts from local midnight", () => {
		const log = [caught("hcat", "2026-07-14T23:59"), caught("hcat", "2026-07-15T00:00")];
		expect(questProgressOf(quest("q1"), log, WED)).toBe(1);
	});

	it("U-Q-08: the streak quest follows the streak, across weeks", () => {
		const log = [10, 11, 12, 13, 14, 15].map((d) => caught("hcat", `2026-07-${d}T12:00`));
		expect(questProgressOf(quest("q4"), log, WED)).toBe(6);
	});
});

describe("periodStart (U-Q-05)", () => {
	it("a week starts on Monday, also seen from a Sunday and from the Monday itself", () => {
		const monday = at("2026-07-13T00:00");
		expect(periodStart("weekly", WED)).toBe(monday);
		expect(periodStart("weekly", at("2026-07-19T23:59"))).toBe(monday);
		expect(periodStart("weekly", monday)).toBe(monday);
	});
});

describe("claimStateOf (U-Q-07)", () => {
	const claims = [{ id: "q1", at: at("2026-07-15T09:00") }];

	it("is unready below the target and claimable at it", () => {
		expect(claimStateOf({ ...quest("q1"), progress: 2 }, [], WED)).toBe("unready");
		expect(claimStateOf({ ...quest("q1"), progress: 3 }, [], WED)).toBe("claimable");
	});

	it("is claimed for the rest of the day, and open again the next", () => {
		expect(claimStateOf({ ...quest("q1"), progress: 3 }, claims, WED)).toBe("claimed");
		expect(claimStateOf({ ...quest("q1"), progress: 3 }, claims, at("2026-07-16T00:00"))).toBe("claimable");
	});
});

describe("quest claims", () => {
	it("reads the old one-per-quest records: collected rewards, and those earned but not collected", () => {
		expect(claimsFromMaps({ q1: 10, q2: 20 }, { q1: 15 })).toEqual([
			{ id: "q1", at: 15 },
			{ id: "q2", at: 20 },
		]);
	});

	it("merges two lists, keeping one claim per quest and period", () => {
		const morning = { id: "q2", at: at("2026-07-15T08:00") };
		const evening = { id: "q2", at: at("2026-07-15T20:00") };
		const nextDay = { id: "q2", at: at("2026-07-16T08:00") };
		expect(mergeClaims([morning], [evening, nextDay])).toEqual([morning, nextDay]);
		expect(mergeClaims([], [morning, evening, nextDay])).toEqual([morning, nextDay]);
	});
});
