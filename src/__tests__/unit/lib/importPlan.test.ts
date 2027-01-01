import { describe, expect, it } from "vitest";

import { type ImportRow, importPlan } from "@/lib/importPlan";
import type { CatchEvent } from "@/lib/streak";

const DAY = 86_400_000;
const NOW = new Date("2026-12-20T12:00").getTime();
const JULY = new Date("2026-07-14T10:00").getTime();
const row = (bugId: string | null, at: number | null, ticked = true): ImportRow => ({
	bugId,
	taken: { at, place: null },
	ticked,
});
const plan = (rows: ImportRow[], catchLog: CatchEvent[] = []) =>
	importPlan(rows, new Set(catchLog.map((c) => c.id)), catchLog, NOW);

describe("what adding each photo would do", () => {
	it("a first photo of a species is new, one of another day a sighting, and one of the same day nothing", () => {
		const rows = [row("lady", JULY), row("lady", JULY + 60_000), row("lady", JULY + DAY), row("hcat", JULY)];
		expect(plan(rows)).toEqual(["new", "same", "again", "new"]);
	});

	it("goes by what is in the Dex already", () => {
		const caught: CatchEvent[] = [{ id: "lady", at: NOW - 30 * DAY, takenAt: JULY }];
		expect(plan([row("lady", JULY), row("lady", JULY - DAY)], caught)).toEqual(["same", "again"]);
	});

	it("an old photo of a known species doesn't stand in the way of one from today", () => {
		const caught: CatchEvent[] = [{ id: "lady", at: NOW - 30 * DAY }];
		expect(plan([row("lady", JULY), row("lady", NOW - 60_000), row("lady", NOW)], caught)).toEqual([
			"again",
			"again",
			"same",
		]);
	});

	it("a species only named by the player is still new to the model", () => {
		expect(plan([row("lady", JULY)], [{ id: "lady", at: JULY, source: "manual" }])).toEqual(["new"]);
	});

	it("a photo without a date can be a first catch, but not a second", () => {
		expect(plan([row("lady", null), row("lady", null)])).toEqual(["new", "same"]);
	});

	it("leaves out photos without a bug, and doesn't count the ones left unticked", () => {
		expect(plan([row(null, JULY), row("lady", JULY, false), row("lady", JULY)])).toEqual([null, "new", "new"]);
	});
});
