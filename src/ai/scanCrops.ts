/**
 * Square crops of a scan photo for the classifier.
 *
 * The model squashes whatever it gets to its input size (256×256). Fed a whole 12 MP frame, a bug inside the
 * reticle ends up a few dozen pixels wide on a busy background, which is far from the tightly
 * framed iNaturalist photos it was trained on. So Scan classifies square crops:
 *
 * - **Tapped:** the user marked the bug. Crops of a few sizes around the tap; the most confident
 *   one wins (the right size depends on the bug, which the tap doesn't tell).
 * - **Not tapped:** auto search. A grid of tiles over the reticle finds a small bug anywhere in it
 *   (the most confident tile), averaged with crops centred on the reticle, which keep big bugs whole.
 *   When even that tile is unsure, the classifier asks for a closer look at it (`closer`).
 *
 * On synthetic shots (docs/ml-roadmap.md, "Scan preprocessing") small bugs are named right in 59% of auto
 * searches and 74% of taps with the closer look; without it, and with the model before, in 35% and 52%.
 *
 * Crops are returned in groups: the classifier keeps the most confident crop of each group and
 * averages the groups, weighting each by how sure it is (see combineScores).
 */

import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

type Size = { width: number; height: number };
export type CropRect = { originX: number; originY: number; width: number; height: number };
/** The reticle in view coordinates: centre and side length. */
export type Reticle = { cx: number; cy: number; side: number };
/** How the photo fills the view: like the camera preview (`cover`) or shown whole (`contain`). */
export type Fit = "cover" | "contain";
/**
 * Where to look, in view coordinates. `reticle` is the on-screen reticle (camera shots); without
 * it the search area is the photo centre. `tap` is where the user marked the bug.
 */
export type Aim = { view: Size; fit: Fit; reticle?: Reticle; tap?: { x: number; y: number } };

/** Crop sides as multiples of the reticle; the last crop is always the photo's full short side. */
const RETICLE_SCALES = [1, 1.6];
/** Crops around a tap, as fractions of the photo's short side: fruit fly to butterfly. */
const TAP_FRACS = [0.06, 0.12, 0.25, 0.5];
/** Auto-search tiles: side and step as fractions of the reticle (a 3×3 grid). */
const TILE = 0.4;
const TILE_STEP = 0.3;
/** The search area for photos without a reticle (gallery), as a fraction of the short side. */
const CENTRE_FRAC = 0.6;
/** Crops are downscaled before saving: the model only needs 256 px and small files decode fast. */
const CROP_PX = 320;

/**
 * Map a square in view coordinates into photo pixels. The camera preview fills the view like CSS
 * `cover` (scaled to fill, centred, overflow cut off), so that mapping holds whether or not the
 * photo was already cropped to the preview's aspect ratio. A gallery photo is shown `contain`.
 */
export function reticleInPhoto(photo: Size, view: Size, reticle: Reticle, fit: Fit = "cover"): Reticle {
	const pick = fit === "cover" ? Math.max : Math.min;
	const scale = pick(view.width / photo.width, view.height / photo.height);
	const offX = (view.width - photo.width * scale) / 2;
	const offY = (view.height - photo.height * scale) / 2;
	return {
		cx: (reticle.cx - offX) / scale,
		cy: (reticle.cy - offY) / scale,
		side: reticle.side / scale,
	};
}

/**
 * Where the bug is, as fractions of the photo (for a shared training photo): the tap if there
 * was one, else the reticle (its side as a share of the photo's short side); empty for a
 * gallery photo, which is searched at its centre.
 */
export function aimFractions(
	photo: Size,
	aim: Aim | undefined,
): { tap?: [number, number]; reticle?: [number, number, number] } {
	if (!aim || photo.width <= 0 || photo.height <= 0) return {};
	if (aim.tap) {
		const p = reticleInPhoto(photo, aim.view, { cx: aim.tap.x, cy: aim.tap.y, side: 0 }, aim.fit);
		return { tap: [p.cx / photo.width, p.cy / photo.height] };
	}
	if (aim.reticle) {
		const p = reticleInPhoto(photo, aim.view, aim.reticle, aim.fit);
		return { reticle: [p.cx / photo.width, p.cy / photo.height, p.side / Math.min(photo.width, photo.height)] };
	}
	return {};
}

/** A square of `side` centred on (cx, cy), shrunk to fit the image and shifted inside it. */
export function squareAround(img: Size, cx: number, cy: number, side: number): CropRect {
	const s = Math.round(Math.min(side, img.width, img.height));
	const clamp = (v: number, max: number) => Math.round(Math.min(Math.max(v, 0), max));
	return {
		originX: clamp(cx - s / 2, img.width - s),
		originY: clamp(cy - s / 2, img.height - s),
		width: s,
		height: s,
	};
}

/** The crop rectangles for a photo: reticle-sized squares, then the largest square. */
export function cropRects(img: Size, target: Reticle): CropRect[] {
	const sides = [...RETICLE_SCALES.map((k) => k * target.side), Math.min(img.width, img.height)];
	return sides.map((side) => squareAround(img, target.cx, target.cy, side));
}

/** Squares around a tapped point, sized for anything from a fruit fly to a butterfly. */
export function tapRects(img: Size, x: number, y: number): CropRect[] {
	const short = Math.min(img.width, img.height);
	return TAP_FRACS.map((f) => squareAround(img, x, y, f * short));
}

/** A closer look at a tile: its corners and its middle, at half its size. */
export function closerRects({ originX: x, originY: y, width }: CropRect): CropRect[] {
	const s = Math.round(width / 2);
	const far = width - s;
	const mid = Math.floor(far / 2);
	const corners = [
		[0, 0],
		[far, 0],
		[0, far],
		[far, far],
		[mid, mid],
	] as const;
	return corners.map(([dx, dy]) => ({ originX: x + dx, originY: y + dy, width: s, height: s }));
}

/** A grid of tiles covering the search area, for a small bug anywhere in it. */
export function tileRects(img: Size, area: Reticle): CropRect[] {
	const side = TILE * area.side;
	const n = Math.round((1 - TILE) / TILE_STEP) + 1;
	const x0 = area.cx - area.side / 2 + side / 2;
	const y0 = area.cy - area.side / 2 + side / 2;
	const rects: CropRect[] = [];
	for (let i = 0; i < n; i++) {
		for (let j = 0; j < n; j++) {
			rects.push(squareAround(img, x0 + i * TILE_STEP * area.side, y0 + j * TILE_STEP * area.side, side));
		}
	}
	return rects;
}

/** Average several label → probability maps (one per crop) into one. */
export function meanScores(maps: Record<string, number>[]): Record<string, number> {
	const out: Record<string, number> = {};
	for (const m of maps) {
		for (const [label, p] of Object.entries(m)) out[label] = (out[label] ?? 0) + p / maps.length;
	}
	return out;
}

export const topScore = (m: Record<string, number>) => Math.max(0, ...Object.values(m));

/** The most confident of several score maps. */
function mostConfident(maps: Record<string, number>[]): Record<string, number> {
	return maps.reduce((best, m) => (topScore(m) > topScore(best) ? m : best));
}

/**
 * Groups of per-crop scores → one map: the most confident crop of each group, averaged with each
 * weighted by its top score. A plain mean let an unsure reticle crop drag down a tile that found the
 * bug: on fake val shots 8% of auto searches cleared Result's bar at that time (≥ 0.7, 0.15 ahead), 21%
 * weighted, still right 99% of the time, with top-1 and top-3 unchanged or slightly up.
 */
export function combineScores(groups: Record<string, number>[][]): Record<string, number> {
	const winners = groups.filter((g) => g.length > 0).map(mostConfident);
	const total = winners.reduce((sum, m) => sum + topScore(m), 0);
	const out: Record<string, number> = {};
	for (const m of winners) {
		const w = topScore(m) / total;
		for (const [label, p] of Object.entries(m)) out[label] = (out[label] ?? 0) + p * w;
	}
	return out;
}

/** The crops of a photo, as file URIs in groups (see combineScores). */
export type ScanFrame = {
	groups: string[][];
	/** Auto search only: closer crops of one tile, by its place in the first group. */
	closer?: (tile: number) => Promise<string[]>;
	/** Lets go of the full-size photo, which `closer` cuts from. Call it when the scan is done. */
	release: () => void;
};

/**
 * Write the crops for `uri`. With a tap:
 * one group of crops around it. Without: one group of search tiles, then each crop centred on the
 * search area as its own group (plus the untouched photo for gallery picks). On any failure it
 * returns just the photo, which is what Scan classified before crops existed.
 */
export async function scanCrops(uri: string, aim?: Aim): Promise<ScanFrame> {
	try {
		// Loading through the manipulator applies EXIF orientation, so width/height and the crops
		// are in upright pixels whatever the camera wrote.
		const photo = await ImageManipulator.manipulate(uri).renderAsync();
		const img = { width: photo.width, height: photo.height };
		const save = async (rects: CropRect[]) => {
			const uris: string[] = [];
			for (const rect of rects) {
				const crop = await ImageManipulator.manipulate(photo)
					.crop(rect)
					.resize({ width: Math.min(CROP_PX, rect.width) })
					.renderAsync();
				uris.push((await crop.saveAsync({ compress: 0.9, format: SaveFormat.JPEG })).uri);
				crop.release();
			}
			return uris;
		};

		const release = () => photo.release();
		if (aim?.tap) {
			const p = reticleInPhoto(img, aim.view, { cx: aim.tap.x, cy: aim.tap.y, side: 0 }, aim.fit);
			return { groups: [await save(tapRects(img, p.cx, p.cy))], release };
		}
		const area = aim?.reticle
			? reticleInPhoto(img, aim.view, aim.reticle, aim.fit)
			: { cx: img.width / 2, cy: img.height / 2, side: CENTRE_FRAC * Math.min(img.width, img.height) };
		const tiles = tileRects(img, area);
		const groups = [await save(tiles), ...(await save(cropRects(img, area))).map((u) => [u])];
		if (!aim?.reticle) groups.push([uri]);
		return { groups, closer: (tile) => save(closerRects(tiles[tile]!)), release };
	} catch {
		return { groups: [[uri]], release: () => undefined };
	}
}
