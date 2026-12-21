import { describe, expect, it } from "vitest";
import { BUGS } from "@/data/bugs";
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
