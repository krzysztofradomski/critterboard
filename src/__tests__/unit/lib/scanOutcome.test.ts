import { describe, expect, it } from "vitest";
import type { Candidate } from "@/ai";
import { scanOutcome } from "@/lib/scanOutcome";

const guesses = (...confidences: number[]) =>
	confidences.map((confidence, i) => ({ bugId: `bug${i}`, confidence }) as Candidate);
const shot = { photoUri: "file:///shot.jpg" };

describe("where a finished scan leads", () => {
	it("a sure guess opens its species", () => {
		expect(scanOutcome(guesses(0.91, 0.05), 33, shot)).toEqual({
			name: "result",
			params: {
				id: "bug0",
				conf: 91,
				sure: true,
				top3: ["bug0", "bug1"],
				top3p: [0.91, 0.05],
				photoUri: "file:///shot.jpg",
			},
		});
	});

	it("two close guesses above the threshold ask the player, however high the first", () => {
		expect(scanOutcome(guesses(0.75, 0.65, 0.1), 33, shot)).toMatchObject({
			name: "disambiguate",
			params: { candidates: ["bug0", "bug1"], confs: [75, 65], top3: ["bug0", "bug1", "bug2"] },
		});
	});

	it("a single unsure guess above the threshold is for the player to confirm", () => {
		expect(scanOutcome(guesses(0.69, 0.2), 33, shot)).toMatchObject({
			name: "disambiguate",
			params: { candidates: ["bug0"], confs: [69], top3: ["bug0", "bug1"] },
		});
	});

	it("nothing above the threshold is no match, and the guesses go along for naming it", () => {
		expect(scanOutcome(guesses(0.32, 0.2), 33, shot)).toMatchObject({
			name: "nomatch",
			params: { top3: ["bug0", "bug1"] },
		});
		expect(scanOutcome([], 33, { photoUri: null })).toEqual({ name: "nomatch", params: { top3: [], top3p: [] } });
	});

	it("follows the player's own threshold", () => {
		expect(scanOutcome(guesses(0.85), 90, shot).name).toBe("nomatch");
		expect(scanOutcome(guesses(0.5, 0.3), 25, shot).name).toBe("disambiguate");
	});
});
