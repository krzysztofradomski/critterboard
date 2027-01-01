import { describe, expect, it, vi } from "vitest";

vi.mock("expo-sharing", () => ({}));

import { type Bug, mergeBugs } from "@/data/bugs";
import { VISION_MODEL_LABEL } from "@/data/visionModel";
import { buildAllDataJson, buildGbifOccurrenceCsv, buildSightingsCsv } from "@/lib/export";
import type { CatchEvent } from "@/lib/streak";
import europe from "../../../../packs/v2/eu-ce.json";

// The pack JSON widens literal types (rarity, traits, …); its shape is checked in packSpecies.test.ts.
const PACK = europe.bugs as unknown as Bug[];
mergeBugs(PACK);
const inOrder = (order: string) => PACK.find((b) => b.facts?.o === order && b.latin.includes(" "))!;

/** The exported rows, keyed by column. */
function rows(log: CatchEvent[]): Array<Record<string, string>> {
	const [head, ...lines] = buildGbifOccurrenceCsv(log, "en", "Ola").body.trim().split("\n");
	const columns = head!.split(",");
	return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [columns[i]!, v])));
}

describe("GBIF export", () => {
	it.each([
		["Araneae", "Arthropoda", "Arachnida"],
		["Opiliones", "Arthropoda", "Arachnida"],
		["Ixodida", "Arthropoda", "Arachnida"],
		["Stylommatophora", "Mollusca", "Gastropoda"],
		["Diptera", "Arthropoda", "Insecta"],
		["Orthoptera", "Arthropoda", "Insecta"],
	])("puts %s where it belongs", (order, phylum, cls) => {
		expect(rows([{ id: inOrder(order).id, at: 1 }])[0]).toMatchObject({
			scientificName: inOrder(order).latin,
			taxonRank: "SPECIES",
			phylum,
			class: cls,
			order,
		});
	});

	it("knows the starter species, which have no facts", () => {
		const [bee, beetle] = rows([
			{ id: "hcat", at: 1 },
			{ id: "lady", at: 2 },
		]);
		expect(bee).toMatchObject({ class: "Insecta", order: "Hymenoptera" });
		expect(beetle).toMatchObject({ class: "Insecta", order: "Coleoptera" });
	});

	it("says when a name is a family, a genus or an order, not a species", () => {
		const rank = (latin: string) => rows([{ id: PACK.find((b) => b.latin === latin)!.id, at: 1 }])[0]!.taxonRank;
		expect([rank("Aphididae"), rank("Epitrix"), rank("Thysanoptera")]).toEqual(["FAMILY", "GENUS", "ORDER"]);
	});

	it("leaves the taxonomy empty when it isn't known", () => {
		mergeBugs([{ ...inOrder("Odonata"), id: "no-facts", latin: "Nomen nescio", traits: [], facts: undefined }]);
		expect(rows([{ id: "no-facts", at: 1 }])[0]).toMatchObject({ phylum: "", class: "", order: "" });
	});

	it("claims no position accuracy, as none was recorded", () => {
		expect(rows([{ id: "lady", at: 1, lat: 50.1, lng: 19.9 }])[0]).toMatchObject({
			decimalLatitude: "50.1",
			decimalLongitude: "19.9",
			coordinateUncertaintyInMeters: "",
			geodeticDatum: "WGS84",
		});
	});

	it("gives the day a library photo was taken, or none when it isn't known", () => {
		const day = Date.UTC(2025, 5, 1, 12);
		const log = [
			{ id: "lady", at: 1000, takenAt: day },
			{ id: "lady", at: 2000, takenAt: null },
		];
		expect(rows(log).map((r) => r.eventDate)).toEqual(["2025-06-01T12:00:00.000Z", ""]);
		const csv = buildSightingsCsv(log, "en").body.trim().split("\n").slice(1);
		expect(csv.map((l) => l.split(",")[0])).toEqual(["2025-06-01T12:00:00.000Z", ""]);
		const all = JSON.parse(buildAllDataJson(new Set(["lady"]), log, "en", "Ola", "id").body);
		expect(all.sightings.map((x: { eventDate: string | null }) => x.eventDate)).toEqual([
			"2025-06-01T12:00:00.000Z",
			null,
		]);
		expect(all.dex.species.find((x: { id: string }) => x.id === "lady").firstCaughtAt).toBe("2025-06-01T12:00:00.000Z");
	});

	it("names who identified it: the model, or the player who named it", () => {
		const [scanned, named] = rows([
			{ id: "lady", at: 1 },
			{ id: "lady", at: 2, source: "manual" },
		]);
		expect(scanned!.identifiedBy).toBe(`Critterboard ${VISION_MODEL_LABEL}`);
		expect(named!.identifiedBy).toBe("Ola");
	});
});
