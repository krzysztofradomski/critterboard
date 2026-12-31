import { describe, expect, it } from "vitest";

import { AVAILABLE_REGION_IDS, REGION_DETAILS, REGIONS, suggestedRegionId } from "@/data/regions";
import de from "../../../../assets/i18n/de.json";
import en from "../../../../assets/i18n/en.json";
import es from "../../../../assets/i18n/es.json";
import pl from "../../../../assets/i18n/pl.json";
import europe from "../../../../packs/v2/eu-ce.json";
import manifest from "../../../../packs/v2/manifest.json";
import northAmerica from "../../../../packs/v2/na.json";

describe("available regions", () => {
	it("match the packs listed in packs/v2/manifest.json", () => {
		expect([...AVAILABLE_REGION_IDS].sort()).toEqual(Object.keys(manifest.packs).sort());
	});

	it("are all known regions", () => {
		const known = new Set(REGIONS.map((r) => r.id));
		for (const id of AVAILABLE_REGION_IDS) expect(known.has(id)).toBe(true);
	});
});

describe("suggestedRegionId", () => {
	it("offers North America there and Europe everywhere else", () => {
		expect(suggestedRegionId("America/New_York")).toBe("na");
		expect(suggestedRegionId("Pacific/Honolulu")).toBe("eu-ce");
		expect(suggestedRegionId("Europe/Warsaw")).toBe("eu-ce");
		expect(suggestedRegionId("Asia/Tokyo")).toBe("eu-ce");
		expect(suggestedRegionId(undefined)).toBe("eu-ce");
	});
});

describe.each([
	["eu-ce", europe],
	["na", northAmerica],
])("region screen of %s", (id, pack) => {
	const detail = REGION_DETAILS[id]!;
	const region = REGIONS.find((r) => r.id === id)!;
	const known = pack.bugs.filter((b) => b.latin in pack.labelMap);

	it("states the species and download sizes of the real pack", () => {
		expect(detail.species).toBe(known.length);
		expect(detail.families.reduce((n, f) => n + f.count, 0)).toBe(known.length);
		expect(region.mapSize).toBe(Math.round(pack.mapBytes / 1e6));
		expect(region.size).toBe(Math.round((pack.modelBytes + pack.icons.bytes + pack.mapBytes) / 1e6));
		expect(detail.size).toBe(region.size);
	});

	it("shows sample species that are in the pack, each with its reason", () => {
		const ids = new Set(pack.bugs.map((b) => b.id));
		const why: Record<string, string> = en.strings.regions.detail[id as "eu-ce" | "na"].why;
		for (const s of detail.samples) {
			expect(ids.has(s.id), s.id).toBe(true);
			expect(why[s.whyKey], s.whyKey).toBeTruthy();
		}
	});
});

describe.each([
	["en", en],
	["pl", pl],
	["de", de],
	["es", es],
])("pack list in %s", (_lang, { strings }) => {
	it.each([
		["eu-ce", europe],
		["na", northAmerica],
	] as const)("promises no more species than the model can name, groups left out (%s)", (id, pack) => {
		// A group, such as a genus, has a one-word Latin name.
		const species = pack.bugs.filter((b) => b.latin in pack.labelMap && b.latin.includes(" ")).length;
		const promised = Number(strings.regions.list[id].sub.split("+")[0]!.replace(/\D/g, ""));
		expect(promised).toBeGreaterThan(species - 100);
		expect(promised).toBeLessThanOrEqual(species);
	});
});

describe("the Europe pack's name", () => {
	it.each([
		["Europe", en],
		["Europa", pl],
		["Europa", de],
		["Europa", es],
	])("is the whole continent, as on its map (%s)", (name, { strings }) => {
		expect(strings.regions.list["eu-ce"].name).toBe(name);
		expect(strings.regions.detail["eu-ce"].notes[0]).not.toMatch(/central|środkow|mittel/i);
	});
});

describe("species in both packs", () => {
	it("are the same entry, so a catch counts once whichever pack is on", () => {
		const eu = new Map(europe.bugs.map((b) => [b.id, b]));
		const both = northAmerica.bugs.filter((b) => eu.has(b.id));
		expect(both.length).toBeGreaterThan(300);
		for (const b of both) expect(b).toEqual(eu.get(b.id));
	});
});
