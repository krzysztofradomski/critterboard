/**
 * What is likely where the photo was taken. A pack carries a table made from millions of sightings: for every
 * 2.5 degree square with enough of them, one character per model class, "#" (0.05, never seen on the continent)
 * to "}" (1), in equal steps of the logarithm. Written by training/vision/place_table.py; keep both in step.
 */
export type PackPlaces = { default: string; cells: Record<string, string> };
export type Position = { lat: number; lng: number };

const STEP = 2.5;
const COLS = 360 / STEP;
const FIRST = "#".charCodeAt(0);
const LEVELS = 90;
const FACTORS = Array.from({ length: LEVELS + 1 }, (_, k) => 0.05 ** (1 - k / LEVELS));
/** The model's class for a photo without an animal; in the label map of packs since nh-3k-v1. */
const NO_ANIMAL = "No animal";

/** The table for a position: its square's, or the continent's when the square or the position isn't known. */
export function placeTable(places: PackPlaces | undefined, at: Position | null | undefined): string | null {
	if (!places) return null;
	const cell = at && Math.floor((at.lat + 90) / STEP) * COLS + (Math.floor((at.lng + 180) / STEP) % COLS);
	return places.cells[String(cell)] ?? places.default;
}

/**
 * The scores of one crop, with species that are unlikely there held back. "No animal" is shared out evenly among
 * the species: as a class of its own an empty tile, always sure that it is empty, would beat the tile with the bug.
 */
export function heldBack(
	scores: Record<string, number>,
	labelMap: Record<string, number>,
	table: string | null,
): Record<string, number> {
	if (!table) return scores;
	const held: Record<string, number> = {};
	let total = 0;
	for (const [label, p] of Object.entries(scores)) {
		const q = p * (FACTORS[table.charCodeAt(labelMap[label]!) - FIRST] ?? 1);
		held[label] = q;
		total += q;
	}
	const empty = held[NO_ANIMAL] ?? 0;
	delete held[NO_ANIMAL];
	const share = empty / Object.keys(held).length;
	for (const label in held) held[label] = (held[label]! + share) / total;
	return held;
}
