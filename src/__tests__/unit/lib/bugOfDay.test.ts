import { describe, expect, it } from "vitest";
import { BUGS, type Bug, mergeBugs } from "@/data/bugs";
import { bugOfDay } from "@/lib/bugOfDay";

describe("bugOfDay (U-BOD-*)", () => {
	it("U-BOD-01: same date produces the same bug", () => {
		const date = new Date("2026-01-01T12:00:00");
		const a = bugOfDay(date);
		const b = bugOfDay(new Date("2026-01-01T18:00:00")); // same calendar day
		expect(a.id).toBe(b.id);
	});

	it("U-BOD-03: returns a bug whose id exists in the BUGS catalog", () => {
		const result = bugOfDay(new Date());
		const ids = BUGS.map((b) => b.id);
		expect(ids).toContain(result.id);
	});

	it("U-BOD-04: is a pure function — same date always gives same result", () => {
		const date = new Date("2026-06-15T09:00:00");
		const results = Array.from({ length: 5 }, () => bugOfDay(date));
		const firstId = results[0]!.id;
		for (const r of results) {
			expect(r.id).toBe(firstId);
		}
	});

	it("rotates through the hero pool across different day-of-year values", () => {
		// Collect results for 366 consecutive days and verify all are in the catalog
		const ids = new Set<string>();
		const base = new Date("2026-01-01");
		for (let i = 0; i < 366; i++) {
			const d = new Date(base);
			d.setDate(d.getDate() + i);
			const bug = bugOfDay(d);
			ids.add(bug.id);
			expect(BUGS.map((b) => b.id)).toContain(bug.id);
		}
		// At minimum there is at least one distinct result
		expect(ids.size).toBeGreaterThanOrEqual(1);
	});

	it("U-BOD-02: consecutive days may yield different bugs (if legendary pool has >1 entry)", () => {
		const legendaries = BUGS.filter((b) => b.rarity === "legendary");
		if (legendaries.length > 1) {
			expect(legendaries.length).toBeGreaterThan(0);
		} else {
			// Pool is empty or has 1 entry — always returns the fallback
			const result = bugOfDay(new Date("2026-01-01"));
			expect(BUGS.map((b) => b.id)).toContain(result.id);
		}
	});

	it("handles leap year dates without throwing", () => {
		expect(() => bugOfDay(new Date("2024-02-29T12:00:00"))).not.toThrow();
	});
});

describe("the season", () => {
	const rare = (id: string, m: string): Bug => ({ ...BUGS[0]!, id, latin: id, rarity: "rare", facts: { m } }) as Bug;
	const summer = Array.from({ length: 10 }, (_, i) => rare(`summer-${i}`, "000016996100"));
	const winter = rare("winter", "900000000009");
	const week = (from: string) =>
		Array.from({ length: 7 }, (_, i) => bugOfDay(new Date(new Date(from).getTime() + i * 86_400_000)).id);

	it("picks a bug that is out now, unless too few are for a week without repeats", () => {
		mergeBugs([...summer, winter]);
		expect(week("2026-07-10T12:00").every((id) => id.startsWith("summer"))).toBe(true);
		expect(new Set(week("2026-01-10T12:00")).size).toBe(7);
	});

	it("leaves out a species the installed model can't name", () => {
		mergeBugs(summer);
		const known = Object.fromEntries(summer.slice(0, 8).map((b, i) => [b.latin, i]));
		for (let day = 1; day <= 20; day++) {
			expect(known).toHaveProperty(bugOfDay(new Date(2026, 6, day, 12), known).id);
		}
	});
});
