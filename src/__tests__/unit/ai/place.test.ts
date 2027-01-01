import { describe, expect, it } from "vitest";
import { heldBack, localTable, placeFactor, placeTable } from "@/ai/place";

const LABELS = { bee: 0, wasp: 1, "No animal": 2 };
const WARSAW = { lat: 52.2, lng: 21 };
// "}" counts in full, "#" is held back to a twentieth. Warsaw's square is number 8144.
const places = { default: "}#}", cells: { "8144": "#}}" } };

describe("what is likely at a place", () => {
	it("comes from the 2.5 degree square, and elsewhere or without a position from the continent", () => {
		expect(placeTable(places, WARSAW)).toBe("#}}");
		expect(placeTable(places, { lat: 49.9, lng: 21 })).toBe("}#}");
		expect(placeTable(places, null)).toBe("}#}");
		expect(placeTable(undefined, WARSAW)).toBeNull();
	});

	it("holds back unlikely species, and shares out what the model put on an empty photo", () => {
		const s = heldBack({ bee: 0.5, wasp: 0.2, "No animal": 0.3 }, LABELS, "}#}");
		// 0.5, 0.01 and 0.3 add up to 0.81; the last one is split between the two species.
		expect(s.bee).toBeCloseTo((0.5 + 0.15) / 0.81);
		expect(s.wasp).toBeCloseTo((0.01 + 0.15) / 0.81);
		expect(s).not.toHaveProperty("No animal");
	});

	it("reads the steps in between, as training/vision/place_table.py writes them", () => {
		const s = heldBack({ bee: 0.5, wasp: 0.5 }, { bee: 0, wasp: 1 }, "}8");
		expect(s.wasp! / s.bee!).toBeCloseTo(0.05 ** (1 - 21 / 90), 6); // about a tenth
	});

	it("leaves the scores of an older pack, which has no table, as they are", () => {
		const scores = { bee: 0.6, wasp: 0.4 };
		expect(heldBack(scores, { bee: 0, wasp: 1 }, null)).toBe(scores);
	});
});

describe("what lives in a square", () => {
	it("is known only where enough was seen", () => {
		expect(localTable(places, WARSAW)).toBe("#}}");
		expect(localTable(places, { lat: 49.9, lng: 21 })).toBeNull();
		expect(localTable(places, null)).toBeNull();
		expect(localTable(undefined, WARSAW)).toBeNull();
	});

	it("says how likely a class is there, from hardly ever to as often as anywhere", () => {
		expect(placeFactor("#}", 0)).toBeCloseTo(0.05);
		expect(placeFactor("#}", 1)).toBe(1);
		expect(placeFactor("#}", undefined)).toBe(0);
	});
});
