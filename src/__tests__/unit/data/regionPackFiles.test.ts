import { describe, expect, it } from "vitest";
import { BUGS, type Bug } from "@/data/bugs";
import { PACK_MANIFEST_URL } from "@/data/regionPacks";
import { VISION_MODEL } from "@/data/visionModel";
import { RARITY_COLOR } from "@/tokens/pb";
import de from "../../../../assets/i18n/de.json";
import en from "../../../../assets/i18n/en.json";
import es from "../../../../assets/i18n/es.json";
import pl from "../../../../assets/i18n/pl.json";
import oldEurope from "../../../../packs/eu-ce.json";
import oldManifest from "../../../../packs/manifest.json";
import oldNorthAmerica from "../../../../packs/na.json";
import europe from "../../../../packs/v2/eu-ce.json";
import manifest from "../../../../packs/v2/manifest.json";
import northAmerica from "../../../../packs/v2/na.json";

const TRAITS = new Set(["pollinator", "beetle", "butterfly", "wasp", "damselfly", "bug"]);
describe.each([
	["eu-ce", europe],
	["na", northAmerica],
] as const)("packs/v2/%s.json", (id, pack) => {
	const bugs = pack.bugs as Bug[];

	it("matches the manifest version", () => {
		expect(manifest.packs[id].version).toBe(pack.version);
		// A pack update may keep its model (e.g. v5 only added icons).
		expect(pack.modelVersion).toBeLessThanOrEqual(pack.version);
	});

	it("states the size of the model file it downloads", () => {
		// Brains and Credits show VISION_MODEL.sizeMb as the download size.
		expect(VISION_MODEL.sizeMb).toBe(Math.round(pack.modelBytes / 1e6));
	});

	it("has a name in every language for the order of every species", () => {
		for (const strings of [en, pl, de, es]) {
			const orders: Record<string, string> = strings.strings.facts.order;
			for (const b of bugs) if (b.facts?.o) expect(orders[b.facts.o], b.facts.o).toBeTruthy();
		}
	});

	it("has an icon for every species in the pack that the model knows, packed back to back in the atlas", () => {
		const icons = pack.icons as { url: string; index: Record<string, number[]> };
		const idOf = new Map(bugs.map((b) => [b.latin, b.id]));
		for (const latin of Object.keys(pack.labelMap)) {
			const id = idOf.get(latin);
			if (id) expect(icons.index[id], latin).toBeDefined();
		}
		const ranges = Object.values(icons.index).sort((x, y) => x[0] - y[0]);
		let next = 0;
		for (const [offset = -1, length = 0] of ranges) {
			expect(offset).toBe(next);
			expect(length).toBeGreaterThan(0);
			next = offset + length;
		}
		expect(icons.url).toMatch(/^https:\/\//);
	});

	it("has a labelMap covering exactly 0..N-1, one entry per species the model is said to know", () => {
		const idx = Object.values(pack.labelMap).sort((a, b) => a - b);
		expect(idx).toEqual(Array.from({ length: idx.length }, (_, i) => i));
		// The model also knows species of other continents; the app drops labels without a bug.
		// Bugs without a label are kept from older packs so earlier catches still resolve.
		expect(VISION_MODEL.species).toBe(Object.keys(pack.labelMap).filter((latin) => latin !== "No animal").length);
	});

	it("says how likely every class is in enough squares, in characters the app can read", () => {
		const tables = [pack.places.default, ...Object.values(pack.places.cells)];
		expect(tables.length).toBeGreaterThan(200);
		const classes = Object.keys(pack.labelMap).length;
		for (const table of tables) expect(table).toMatch(new RegExp(`^[#-}]{${classes}}$`));
		// A photo without an animal is as likely everywhere.
		expect(pack.labelMap["No animal"]).toBe(classes - 1);
		expect(new Set(tables.map((table) => table.slice(-1)))).toEqual(new Set(["}"]));
	});

	it("names every species (English common name or its Latin name)", () => {
		for (const b of bugs) expect(b.name.trim().length).toBeGreaterThan(0);
	});

	it("has unique ids and valid rarity / traits", () => {
		expect(new Set(bugs.map((b) => b.id)).size).toBe(bugs.length);
		for (const b of bugs) {
			expect(Object.keys(RARITY_COLOR)).toContain(b.rarity);
			for (const t of b.traits) expect(TRAITS.has(t)).toBe(true);
			expect(b.name.length).toBeGreaterThan(0);
		}
	});

	it("keeps the ids of the bundled species so existing catches stay valid", () => {
		const byLatin = new Map(bugs.map((b) => [b.latin, b.id]));
		for (const b of BUGS) {
			if (id === "eu-ce") expect(byLatin.get(b.latin)).toBe(b.id);
			else expect(byLatin.get(b.latin) ?? b.id).toBe(b.id);
		}
	});
});

describe("the taxonomy of both packs", () => {
	// The wider answer adds up scores by genus, family and order, and names the family.
	const species = [...europe.bugs, ...northAmerica.bugs] as Bug[];
	const groups = (key: (b: Bug) => string | undefined, value: (b: Bug) => string | undefined) => {
		const found = new Map<string, Set<string>>();
		for (const b of species) {
			const [k, v] = [key(b), value(b)];
			if (k && v) found.set(k, (found.get(k) ?? new Set()).add(v));
		}
		return [...found].filter(([, values]) => values.size > 1).map(([k, values]) => [k, ...values]);
	};

	it("puts a genus in one family and a family in one order", () => {
		expect(
			groups(
				(b) => b.latin.split(" ")[0],
				(b) => b.facts?.fa,
			),
		).toEqual([]);
		expect(
			groups(
				(b) => b.facts?.fa,
				(b) => b.facts?.o,
			),
		).toEqual([]);
	});

	it("knows the order and family of every species", () => {
		const missing = species.filter((b) => b.latin.includes(" ") && !(b.facts?.o && b.facts.fa));
		expect(missing.map((b) => b.latin)).toEqual([]);
	});

	it.each([
		["Polistes dominula", "Vespidae"], // GBIF's old backbone: Eumenidae
		["Brintesia circe", "Nymphalidae"], // Lycaenidae
		["Petrophora chlorosata", "Geometridae"], // Pterophoridae
	])("files %s under %s", (latin, family) => {
		expect(species.find((b) => b.latin === latin)?.facts?.fa).toBe(family);
	});
});

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

describe("the packs of app versions before 1.7", () => {
	// Those apps update from packs/manifest.json on their own and can't read a model with a "No animal" class.
	it.each([
		["eu-ce", oldEurope, 27],
		["na", oldNorthAmerica, 7],
	] as const)("%s stays as it was", (id, pack, version) => {
		expect(pack.version).toBe(version);
		expect(oldManifest.packs[id].version).toBe(version);
		expect(pack.labelMap).not.toHaveProperty("No animal");
	});
});

const HOST = "https://packs.critterboard.app/";

it("the app downloads nothing from GitHub, which limits how often one address may ask", () => {
	const urls = [
		...Object.values(manifest.packs).map((p) => p.url),
		...[europe, northAmerica].flatMap((p) => [p.modelUrl, p.mapUrl, (p.icons as { url: string }).url]),
		PACK_MANIFEST_URL,
	];
	for (const url of urls) expect(url.startsWith(HOST), url).toBe(true);
});

describe.each([
	["packs/eu-ce.json", oldEurope],
	["packs/na.json", oldNorthAmerica],
	["packs/v2/eu-ce.json", europe],
	["packs/v2/na.json", northAmerica],
] as const)("%s pinned checksums", (_file, pack) => {
	// The app discards a download that doesn't match; a stale pin would break every install.
	// Re-pin with: python3 tools/packs/pin_checksums.py
	const local = (url: string) => readFileSync(url.replace(HOST, "packs/").replace(/^.*\/critterboard\/main\//, ""));
	const icons = pack.icons as { url: string; bytes: number; md5: string };
	it.each([
		["model", pack.modelUrl, pack.modelBytes, pack.modelMd5],
		["map", pack.mapUrl, pack.mapBytes, pack.mapMd5],
		["icons", icons.url, icons.bytes, icons.md5],
	])("%s matches the committed file", (_name, url, bytes, md5) => {
		const file = local(url);
		expect(file.length).toBe(bytes);
		expect(createHash("md5").update(file).digest("hex")).toBe(md5);
	});
});
