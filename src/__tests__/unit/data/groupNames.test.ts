import { describe, expect, it } from "vitest";
import type { Bug } from "@/data/bugs";
import names from "@/data/groupNames.json";
import europe from "../../../../packs/eu-ce.json";
import northAmerica from "../../../../packs/na.json";

const facts = [...(europe.bugs as Bug[]), ...(northAmerica.bugs as Bug[])].flatMap((b) => b.facts ?? []);
const groups = [...new Set(facts.flatMap((f) => [f.fa, f.o]))].filter((g) => g !== undefined).sort();
const byLatin: Record<string, Record<string, string>> = names;

describe("everyday names of families and orders", () => {
	it("cover every family and order of both packs, and nothing else", () => {
		expect(Object.keys(names).sort()).toEqual(groups);
	});

	// They follow "It's …", "To …", "Das ist …" and "Es …", so they carry their article.
	it.each([
		["en", /^an? \S/],
		["pl", /^\p{Ll}/u],
		["de", /^eine? \p{L}/u],
		["es", /^una? \p{Ll}/u],
	])("fit into the sentence in every case (%s)", (language, shape) => {
		const bad = groups.filter((g) => !shape.test(byLatin[g]?.[language] ?? "") || /\s$/.test(byLatin[g]![language]!));
		expect(bad).toEqual([]);
	});
});
