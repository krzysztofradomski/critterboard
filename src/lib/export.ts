import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";

import { allBugs, type Bug, findBug } from "@/data/bugs";
import { VISION_MODEL_LABEL } from "@/data/visionModel";
import type { LangId } from "@/i18n";
import { bugName } from "@/i18n/helpers";
import { type CatchEvent, seenAt } from "@/lib/streak";

/**
 * Filename-safe local-day stamp (`YYYY-MM-DD`). The exported file lands
 * in the user's chosen share target as-is, so we keep the slug ASCII and
 * extension-free — the caller appends `.json` / `.csv`.
 */
function todayStamp(now: number = Date.now()): string {
	const d = new Date(now);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

/**
 * What you get when you build an export blob in memory: the rendered
 * payload + the suggested filename. Decoupled from the actual file/share
 * step so unit tests (and the i18n toast) can see the deterministic
 * outputs without going through the OS sheet.
 */
export type ExportBlob = {
	filename: string;
	mimeType: string;
	body: string;
};

// ──────────────────────────────────────────────────────────────────────────
// JSON export — the dex
// ──────────────────────────────────────────────────────────────────────────

/** When each species was first seen. */
function firstSeen(catchLog: ReadonlyArray<CatchEvent>): Map<string, number> {
	const first = new Map<string, number>();
	for (const e of catchLog) {
		const at = seenAt(e);
		if (at !== null && at < (first.get(e.id) ?? Number.POSITIVE_INFINITY)) first.set(e.id, at);
	}
	return first;
}

/** The day of a sighting, for a file others read: nothing rather than the day a photo was added. */
const isoSeen = (e: CatchEvent): string | null => {
	const at = seenAt(e);
	return at === null ? null : new Date(at).toISOString();
};

/**
 * Build the dex export JSON. Includes every known species (bundled +
 * installed region packs), flagged
 * `caught: true/false`. `firstCaughtAt` is the earliest catchLog
 * timestamp for that species (or null if not caught yet) — gives the
 * user a real history they can re-import or grep through.
 */
export function buildDexJson(
	dex: ReadonlySet<string>,
	catchLog: ReadonlyArray<CatchEvent>,
	lang: LangId,
	trainerName: string,
	now: number = Date.now(),
): ExportBlob {
	const firstAt = firstSeen(catchLog);

	const bugs = allBugs();
	const species = bugs.map((b) => ({
		id: b.id,
		name: bugName(lang, b.id),
		latin: b.latin,
		rarity: b.rarity,
		tier: b.tier,
		xp: b.xp,
		caught: dex.has(b.id),
		firstCaughtAt: firstAt.has(b.id) ? new Date(firstAt.get(b.id)!).toISOString() : null,
	}));

	const payload = {
		schema: "critterboard.dex.v1",
		exportedAt: new Date(now).toISOString(),
		trainer: trainerName,
		caught: dex.size,
		total: bugs.length,
		species,
	};

	return {
		filename: `critterboard-dex-${todayStamp(now)}.json`,
		mimeType: "application/json",
		body: JSON.stringify(payload, null, 2),
	};
}

// ──────────────────────────────────────────────────────────────────────────
// CSV export — sightings (one row per catch event)
// ──────────────────────────────────────────────────────────────────────────

const CSV_COLUMNS = ["caughtAt", "bugId", "name", "latin", "rarity", "xp"] as const;

/**
 * RFC 4180-ish CSV escaping: wrap in quotes if the field contains comma,
 * quote, or newline; escape inner quotes by doubling them. Keeps the
 * file openable directly in Numbers / Excel / pandas.
 */
function csvField(value: string | number): string {
	const s = String(value);
	if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
	return s;
}

export function buildSightingsCsv(
	catchLog: ReadonlyArray<CatchEvent>,
	lang: LangId,
	now: number = Date.now(),
): ExportBlob {
	const lines: string[] = [CSV_COLUMNS.join(",")];
	const sorted = [...catchLog].sort((a, b) => a.at - b.at);
	for (const e of sorted) {
		const bug = findBug(e.id);
		lines.push(
			[isoSeen(e) ?? "", e.id, bugName(lang, e.id), bug?.latin ?? "", bug?.rarity ?? "", bug?.xp ?? 0]
				.map(csvField)
				.join(","),
		);
	}

	return {
		filename: `critterboard-sightings-${todayStamp(now)}.csv`,
		mimeType: "text/csv",
		body: `${lines.join("\n")}\n`,
	};
}

// ──────────────────────────────────────────────────────────────────────────
// GBIF Darwin Core occurrence CSV
// ──────────────────────────────────────────────────────────────────────────

const GBIF_COLUMNS = [
	"occurrenceID",
	"basisOfRecord",
	"eventDate",
	"scientificName",
	"vernacularName",
	"taxonRank",
	"kingdom",
	"phylum",
	"class",
	"order",
	"decimalLatitude",
	"decimalLongitude",
	"coordinateUncertaintyInMeters",
	"geodeticDatum",
	"datasetName",
	"recordedBy",
	"identifiedBy",
] as const;

/** Orders in the packs that aren't insects. */
const NOT_INSECTS: Record<string, { phylum: string; class: string }> = {
	Araneae: { phylum: "Arthropoda", class: "Arachnida" },
	Ixodida: { phylum: "Arthropoda", class: "Arachnida" },
	Opiliones: { phylum: "Arthropoda", class: "Arachnida" },
	Scorpiones: { phylum: "Arthropoda", class: "Arachnida" },
	Trombidiformes: { phylum: "Arthropoda", class: "Arachnida" },
	Stylommatophora: { phylum: "Mollusca", class: "Gastropoda" },
};

/** The pack's order; without one (starter species, a few in the packs) only what is certain. */
function orderOf(bug: Bug): string {
	if (bug.facts?.o) return bug.facts.o;
	if (bug.traits.includes("beetle")) return "Coleoptera";
	if (bug.traits.includes("butterfly")) return "Lepidoptera";
	if (bug.traits.includes("wasp") || /^(Apis|Bombus) /.test(bug.latin)) return "Hymenoptera";
	if (bug.traits.includes("damselfly")) return "Odonata";
	if (bug.traits.includes("bug")) return "Hemiptera";
	return "";
}

/** Darwin Core taxonomy. Empty where unknown: GBIF then goes by the scientific name. */
function taxonomy(bug: Bug | undefined): { rank: string; phylum: string; class: string; order: string } {
	if (!bug) return { rank: "", phylum: "", class: "", order: "" };
	const order = orderOf(bug);
	const higher = NOT_INSECTS[order] ?? (order ? { phylum: "Arthropoda", class: "Insecta" } : { phylum: "", class: "" });
	// Some pests are only told apart to a family, a genus or an order.
	const rank = bug.latin.includes(" ")
		? "SPECIES"
		: bug.latin === order
			? "ORDER"
			: bug.latin.endsWith("idae")
				? "FAMILY"
				: "GENUS";
	return { rank, ...higher, order };
}

/**
 * Darwin Core occurrence CSV compatible with GBIF's occurrence upload
 * format. One row per catch event. Coordinates are included when the catch
 * has them (the OS allowed location); their accuracy isn't recorded, so
 * the uncertainty stays empty rather than claiming a figure.
 */
export function buildGbifOccurrenceCsv(
	catchLog: ReadonlyArray<CatchEvent>,
	lang: LangId,
	trainerName: string,
	now: number = Date.now(),
): ExportBlob {
	const lines: string[] = [GBIF_COLUMNS.join(",")];
	const sorted = [...catchLog].sort((a, b) => a.at - b.at);
	for (const e of sorted) {
		const bug = findBug(e.id);
		const taxon = taxonomy(bug);
		const hasCoords = typeof e.lat === "number" && typeof e.lng === "number";
		lines.push(
			[
				`critterboard:${e.id}:${e.at}`,
				"HumanObservation",
				isoSeen(e) ?? "",
				bug?.latin ?? e.id,
				bugName(lang, e.id),
				taxon.rank,
				"Animalia",
				taxon.phylum,
				taxon.class,
				taxon.order,
				hasCoords ? String(e.lat) : "",
				hasCoords ? String(e.lng) : "",
				"",
				hasCoords ? "WGS84" : "",
				"Critterboard",
				trainerName,
				e.source === "manual" ? trainerName : `Critterboard ${VISION_MODEL_LABEL}`,
			]
				.map(csvField)
				.join(","),
		);
	}
	return {
		filename: `critterboard-gbif-${todayStamp(now)}.csv`,
		mimeType: "text/csv",
		body: `${lines.join("\n")}\n`,
	};
}

// ──────────────────────────────────────────────────────────────────────────
// Full user-data export — single JSON bundle (dex + sightings + profile)
// ──────────────────────────────────────────────────────────────────────────

/**
 * Bundles all locally stored user data into one JSON file. Suitable for a
 * "download my data" GDPR-style flow. Includes the pseudonymous device ID
 * so the user can cross-reference any server-side records.
 */
export function buildAllDataJson(
	dex: ReadonlySet<string>,
	catchLog: ReadonlyArray<CatchEvent>,
	lang: LangId,
	trainerName: string,
	deviceUserId: string,
	now: number = Date.now(),
): ExportBlob {
	const firstAt = firstSeen(catchLog);

	const payload = {
		schema: "critterboard.userdata.v1",
		exportedAt: new Date(now).toISOString(),
		trainer: trainerName,
		deviceUserId,
		dex: {
			caught: dex.size,
			total: allBugs().length,
			species: allBugs().map((b) => ({
				id: b.id,
				name: bugName(lang, b.id),
				latin: b.latin,
				rarity: b.rarity,
				caught: dex.has(b.id),
				firstCaughtAt: firstAt.has(b.id) ? new Date(firstAt.get(b.id)!).toISOString() : null,
			})),
		},
		sightings: [...catchLog]
			.sort((a, b) => a.at - b.at)
			.map((e) => {
				const bug = findBug(e.id);
				const entry: Record<string, unknown> = {
					eventDate: isoSeen(e),
					speciesId: e.id,
					scientificName: bug?.latin ?? e.id,
					vernacularName: bugName(lang, e.id),
					basisOfRecord: "HumanObservation",
				};
				if (typeof e.lat === "number") entry.decimalLatitude = e.lat;
				if (typeof e.lng === "number") entry.decimalLongitude = e.lng;
				return entry;
			}),
	};

	return {
		filename: `critterboard-mydata-${todayStamp(now)}.json`,
		mimeType: "application/json",
		body: JSON.stringify(payload, null, 2),
	};
}

// ──────────────────────────────────────────────────────────────────────────
// Share — write blob to cache + hand to OS share sheet
// ──────────────────────────────────────────────────────────────────────────

export type ShareOutcome =
	{ ok: true; filename: string } | { ok: false; reason: "unavailable" | "error"; filename: string };

/**
 * Write the blob into the app's cache directory and present the OS share
 * sheet. The cache dir is the right home for these — the user has
 * already pulled the data into a share target by the time control
 * returns, and we don't want to bloat documents-on-disk with copies.
 *
 * Returns the outcome so the caller can show a truthful toast (saved vs.
 * unavailable vs. error).
 */
export async function shareBlob(blob: ExportBlob): Promise<ShareOutcome> {
	const dir = FileSystem.cacheDirectory;
	if (!dir) return { ok: false, reason: "unavailable", filename: blob.filename };

	const uri = dir + blob.filename;
	try {
		await FileSystem.writeAsStringAsync(uri, blob.body, {
			encoding: FileSystem.EncodingType.UTF8,
		});
		if (!(await Sharing.isAvailableAsync())) {
			return { ok: false, reason: "unavailable", filename: blob.filename };
		}
		await Sharing.shareAsync(uri, {
			mimeType: blob.mimeType,
			dialogTitle: blob.filename,
			UTI: blob.mimeType === "application/json" ? "public.json" : "public.comma-separated-values-text",
		});
		return { ok: true, filename: blob.filename };
	} catch {
		return { ok: false, reason: "error", filename: blob.filename };
	}
}
