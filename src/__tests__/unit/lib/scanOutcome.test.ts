import { beforeAll, describe, expect, it } from "vitest";
import type { Candidate } from "@/ai";
import { BUGS, type Bug, mergeBugs } from "@/data/bugs";
import { scanOutcome } from "@/lib/scanOutcome";

const guesses = (...confidences: number[]) =>
	confidences.map((confidence, i) => ({ bugId: `bug${i}`, confidence }) as Candidate);
const shot = { photoUri: "file:///shot.jpg" };
const tapped = { ...shot, aim: { view: { width: 400, height: 800 }, fit: "cover", tap: { x: 1, y: 1 } } as const };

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
		expect(scanOutcome(guesses(0.79, 0.2), 33, shot)).toMatchObject({
			name: "disambiguate",
			params: { candidates: ["bug0"], confs: [79], top3: ["bug0", "bug1"] },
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
		expect(scanOutcome(guesses(0.9), 90, shot).name).toBe("result");
		expect(scanOutcome(guesses(0.5, 0.3), 25, shot).name).toBe("disambiguate");
	});

	describe("with every species the model scored", () => {
		const ground = (n: number): Bug => ({
			...BUGS[0]!,
			id: `ground${n}`,
			latin: `Carabus sp${n}`,
			facts: { fa: "Carabidae", o: "Coleoptera" },
		});
		beforeAll(() => mergeBugs([0, 1, 2, 3, 4].map(ground)));
		const scores = (...confidences: number[]) =>
			confidences.map((confidence, i) => ({ bugId: `ground${i}`, confidence }));
		const wider = { level: "genus", latin: "Carabus", family: "Carabidae", order: "Coleoptera" };

		it("offers and shares the best three, and says what the rest adds up to", () => {
			const { name, params } = scanOutcome(scores(0.4, 0.2, 0.1, 0.1, 0.1), 10, shot);
			expect(name).toBe("disambiguate");
			expect(params).toMatchObject({
				candidates: ["ground0", "ground1", "ground2"],
				top3: ["ground0", "ground1", "ground2"],
				top3p: [0.4, 0.2, 0.1],
				wider,
			});
		});

		it("says it too when no species reaches the player's threshold", () => {
			expect(scanOutcome(scores(0.3, 0.2, 0.2, 0.1, 0.1), 33, shot)).toMatchObject({
				name: "nomatch",
				params: { top3: ["ground0", "ground1", "ground2"], wider },
			});
		});

		it("leaves a sure species, and a scan that knows nothing, as they are", () => {
			expect(scanOutcome(scores(0.8, 0.1), 33, shot).params).not.toHaveProperty("wider");
			expect(scanOutcome(scores(0.4, 0.2), 33, shot).params).not.toHaveProperty("wider");
		});

		it.each([10, 33, 95])(
			"needs the scan's own cutoff for a group too, whatever the player's threshold (%i)",
			(min) => {
				expect(scanOutcome(scores(0.5, 0.3), min, shot).params).toMatchObject({ wider });
				expect(scanOutcome(scores(0.5, 0.29), min, shot).params).not.toHaveProperty("wider");
				expect(scanOutcome(scores(0.5, 0.35), min, tapped).params).toMatchObject({ wider });
				expect(scanOutcome(scores(0.5, 0.34), min, tapped).params).not.toHaveProperty("wider");
			},
		);
	});

	it.each([
		["the automatic search", shot, 0.8],
		["a tap", tapped, 0.85],
	])("is sure of a species after %s from its own cutoff", (_how, taken, cutoff) => {
		expect(scanOutcome(guesses(cutoff, 0.1), 33, taken).name).toBe("result");
		expect(scanOutcome(guesses(cutoff - 0.01, 0.1), 33, taken).name).toBe("disambiguate");
	});
});
