import { describe, expect, it } from "vitest";
import type { Bug } from "@/data/bugs";
import { widerAnswer } from "@/lib/widerAnswer";

const species: Record<string, [latin: string, fa?: string, o?: string]> = {
	nemoralis: ["Carabus nemoralis", "Carabidae", "Coleoptera"],
	violaceus: ["Carabus violaceus", "Carabidae", "Coleoptera"],
	pterostichus: ["Pterostichus melanarius", "Carabidae", "Coleoptera"],
	ladybird: ["Coccinella septempunctata", "Coccinellidae", "Coleoptera"],
	bee: ["Apis mellifera", "Apidae", "Hymenoptera"],
	aphids: ["Aphididae", "Aphididae", "Hemiptera"],
	lacebugs: ["Corythucha", "Tingidae", "Hemiptera"],
	thrips: ["Thysanoptera", undefined, "Thysanoptera"],
	noFacts: ["Nomen nescio"],
};
const find = (id: string) => {
	const s = species[id];
	return s && ({ id, latin: s[0], facts: { fa: s[1], o: s[2] } } as Bug); // the rule reads only these
};
const answer = (scores: Record<string, number>, cutoff = 0.8) =>
	widerAnswer(
		Object.entries(scores).map(([bugId, confidence]) => ({ bugId, confidence })),
		cutoff,
		find,
	);

describe("what a scan knows when the species isn't sure", () => {
	it.each([
		[
			"the genus, when its species share the score",
			{ nemoralis: 0.45, violaceus: 0.4, bee: 0.1 },
			{ level: "genus", latin: "Carabus", family: "Carabidae", order: "Coleoptera" },
		],
		[
			"the family, when the genus isn't sure",
			{ nemoralis: 0.45, violaceus: 0.2, pterostichus: 0.2, bee: 0.1 },
			{ level: "family", latin: "Carabidae", family: "Carabidae", order: "Coleoptera" },
		],
		[
			"the order, when the family isn't sure",
			{ nemoralis: 0.45, pterostichus: 0.1, ladybird: 0.3, bee: 0.1 },
			{ level: "order", latin: "Coleoptera", order: "Coleoptera" },
		],
		["nothing, when the scores are spread out", { nemoralis: 0.4, ladybird: 0.3, bee: 0.3 }, null],
		["nothing, for no scores at all", {}, null],
		[
			"the family, from a model label that is a whole family",
			{ aphids: 0.85 },
			{ level: "family", latin: "Aphididae", family: "Aphididae", order: "Hemiptera" },
		],
		[
			"the genus, from a model label that is a whole genus",
			{ lacebugs: 0.85 },
			{ level: "genus", latin: "Corythucha", family: "Tingidae", order: "Hemiptera" },
		],
		[
			"the order, from a model label that is a whole order",
			{ thrips: 0.85 },
			{ level: "order", latin: "Thysanoptera", order: "Thysanoptera" },
		],
		["nothing about a species whose family isn't known", { noFacts: 0.7, missing: 0.2 }, null],
	] as const)("%s", (_label, scores, expected) => {
		expect(answer(scores)).toEqual(expected);
	});

	it("counts many small scores, and reaches the cutoff exactly", () => {
		expect(answer({ nemoralis: 0.2, violaceus: 0.2, pterostichus: 0.2, ladybird: 0.2 })?.level).toBe("order");
		expect(answer({ nemoralis: 0.7, violaceus: 0.1 })?.level).toBe("genus");
		expect(answer({ nemoralis: 0.7, violaceus: 0.09 })).toBeNull();
		expect(answer({ nemoralis: 0.7, violaceus: 0.1 }, 0.85)).toBeNull();
	});
});
