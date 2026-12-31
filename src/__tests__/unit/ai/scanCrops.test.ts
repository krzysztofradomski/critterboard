import { beforeEach, describe, expect, it, vi } from "vitest";

/** The photo on the phone, every crop saved from it (size in px), and what is still held in memory. */
const { photo, saved, inMemory } = vi.hoisted(() => ({
	photo: { width: 3000, height: 4000, broken: false },
	saved: [] as { side: number; savedAs: number }[],
	inMemory: { images: 0 },
}));
vi.mock("expo-image-manipulator", () => {
	const image = (width: number, height: number) => {
		inMemory.images += 1;
		return {
			width,
			height,
			release: () => {
				inMemory.images -= 1;
			},
			saveAsync: async () => ({ uri: `crop${saved.length}` }),
		};
	};
	return {
		SaveFormat: { JPEG: "jpeg" },
		ImageManipulator: {
			manipulate: (source: string | object) => {
				const work = { side: 0, savedAs: 0 };
				const context = {
					crop: (r: { width: number }) => {
						work.side = r.width;
						return context;
					},
					resize: (r: { width: number }) => {
						work.savedAs = r.width;
						return context;
					},
					renderAsync: async () => {
						if (photo.broken) throw new Error("not an image");
						if (typeof source === "string") return image(photo.width, photo.height);
						saved.push(work);
						return image(work.savedAs, work.savedAs);
					},
				};
				return context;
			},
		},
	};
});

import {
	closerRects,
	combineScores,
	cropRects,
	meanScores,
	reticleInPhoto,
	scanCrops,
	squareAround,
	tapRects,
	tileRects,
} from "@/ai/scanCrops";

describe("scanCrops geometry", () => {
	it("maps the reticle into a photo the preview fills like CSS cover", () => {
		// 393×852 pt screen, 3024×4032 photo: height fits (scale 852/4032), the sides are cut off.
		const r = reticleInPhoto(
			{ width: 3024, height: 4032 },
			{ width: 393, height: 852 },
			{
				cx: 196.5,
				cy: 852 * 0.46,
				side: 220,
			},
		);
		expect(r.cx).toBeCloseTo(1512);
		expect(r.cy).toBeCloseTo(4032 * 0.46);
		expect(r.side).toBeCloseTo((220 * 4032) / 852);
	});

	it("maps exactly when the photo already has the preview aspect ratio", () => {
		const r = reticleInPhoto({ width: 786, height: 1704 }, { width: 393, height: 852 }, { cx: 100, cy: 200, side: 50 });
		expect(r).toEqual({ cx: 200, cy: 400, side: 100 });
	});

	it("keeps squares inside the image, shifting and shrinking as needed", () => {
		expect(squareAround({ width: 1000, height: 800 }, 50, 50, 200)).toEqual({
			originX: 0,
			originY: 0,
			width: 200,
			height: 200,
		});
		expect(squareAround({ width: 1000, height: 800 }, 990, 790, 200)).toEqual({
			originX: 800,
			originY: 600,
			width: 200,
			height: 200,
		});
		expect(squareAround({ width: 1000, height: 800 }, 500, 400, 5000)).toEqual({
			originX: 100,
			originY: 0,
			width: 800,
			height: 800,
		});
	});

	it("makes reticle-sized, wider and full short-side crops", () => {
		const rects = cropRects({ width: 3000, height: 4000 }, { cx: 1500, cy: 1840, side: 1000 });
		expect(rects.map((r) => r.width)).toEqual([1000, 1600, 3000]);
		expect(rects[0]).toEqual({ originX: 1000, originY: 1340, width: 1000, height: 1000 });
	});

	it("averages per-crop probabilities, counting a missing label as 0", () => {
		const m = meanScores([
			{ a: 0.8, b: 0.2 },
			{ a: 0.4, b: 0.5, c: 0.1 },
		]);
		expect(m.a).toBeCloseTo(0.6);
		expect(m.b).toBeCloseTo(0.35);
		expect(m.c).toBeCloseTo(0.05);
	});

	it("maps a tap on a gallery photo shown whole (contain), letterboxed above and below", () => {
		// 393×852 view, 4000×3000 photo: width fits (scale 393/4000), bands above and below.
		const scale = 393 / 4000;
		const band = (852 - 3000 * scale) / 2;
		const p = reticleInPhoto(
			{ width: 4000, height: 3000 },
			{ width: 393, height: 852 },
			{ cx: 393 / 2, cy: band + 10, side: 0 },
			"contain",
		);
		expect(p.cx).toBeCloseTo(2000);
		expect(p.cy).toBeCloseTo(10 / scale);
	});

	it("crops around a tap at fruit-fly to butterfly sizes, inside the photo", () => {
		const rects = tapRects({ width: 3000, height: 4000 }, 2950, 100);
		expect(rects.map((r) => r.width)).toEqual([180, 360, 750, 1500]);
		for (const r of rects) {
			expect(r.originX + r.width).toBeLessThanOrEqual(3000);
			expect(r.originY).toBeGreaterThanOrEqual(0);
		}
	});

	it("tiles the search area in a 3×3 grid that spans it edge to edge", () => {
		const rects = tileRects({ width: 3000, height: 4000 }, { cx: 1500, cy: 1840, side: 1000 });
		expect(rects).toHaveLength(9);
		expect(rects.every((r) => r.width === 400)).toBe(true);
		expect(Math.min(...rects.map((r) => r.originX))).toBe(1000);
		expect(Math.max(...rects.map((r) => r.originX + r.width))).toBe(2000);
		expect(Math.min(...rects.map((r) => r.originY))).toBe(1340);
		expect(Math.max(...rects.map((r) => r.originY + r.height))).toBe(2340);
	});

	it("looks closer at the four corners and the middle of a tile", () => {
		const rects = closerRects({ originX: 100, originY: 200, width: 400, height: 400 });
		expect(rects.map((r) => [r.originX, r.originY])).toEqual([
			[100, 200],
			[300, 200],
			[100, 400],
			[300, 400],
			[200, 300],
		]);
		expect(rects.every((r) => r.width === 200 && r.height === 200)).toBe(true);
	});

	it("keeps the most confident crop of each group, then averages the groups weighted by their top score", () => {
		const tiles = [
			{ a: 0.3, b: 0.3 },
			{ a: 0.1, b: 0.9 },
		]; // tile 2 found the bug
		// A sure group (0.9) counts more than an unsure one (0.5): b = (0.9·0.9 + 0.5·0.5) / 1.4.
		const m = combineScores([tiles, [{ a: 0.5, b: 0.5 }], []]);
		expect(m.a).toBeCloseTo(0.34 / 1.4);
		expect(m.b).toBeCloseTo(1.06 / 1.4);
	});
});

import { aimFractions } from "@/ai/scanCrops";

describe("aimFractions", () => {
	const photo = { width: 3024, height: 4032 };
	const view = { width: 375, height: 812 };
	it("maps the camera reticle to photo fractions (side as a share of the short side)", () => {
		const a = aimFractions(photo, { view, fit: "cover", reticle: { cx: 187.5, cy: 0.46 * 812, side: 220 } });
		expect(a.reticle![0]).toBeCloseTo(0.5, 4);
		expect(a.reticle![1]).toBeCloseTo(0.46, 4);
		expect(a.reticle![2]).toBeCloseTo(1092.41 / 3024, 3);
	});
	it("prefers the tap, and maps it through the same cover fit", () => {
		const a = aimFractions(photo, {
			view,
			fit: "cover",
			reticle: { cx: 187.5, cy: 373.5, side: 220 },
			tap: { x: 187.5, y: 406 },
		});
		expect(a.reticle).toBeUndefined();
		expect(a.tap![0]).toBeCloseTo(0.5, 4);
		expect(a.tap![1]).toBeCloseTo(0.5, 2);
	});
	it("is empty without an aim (gallery photo searched at its centre)", () => {
		expect(aimFractions(photo, undefined)).toEqual({});
	});
});

describe("the crops a scan looks at", () => {
	const view = { width: 300, height: 400 }; // the preview shows the whole photo, 10 px to a point
	const reticle = { cx: 150, cy: 200, side: 100 };

	beforeEach(() => {
		saved.length = 0;
		inMemory.images = 0;
		photo.broken = false;
	});

	it("without a tap: a grid of tiles over the reticle as one group, then each centred crop on its own", async () => {
		const { groups } = await scanCrops("photo.jpg", { view, fit: "cover", reticle });
		expect(groups.map((g) => g.length)).toEqual([9, 1, 1, 1]);
		expect(saved.map((c) => c.side)).toEqual([...Array.from({ length: 9 }, () => 400), 1000, 1600, 3000]);
		expect(new Set(groups.flat()).size).toBe(12);
	});

	it("with a tap: only crops around it, all in one group", async () => {
		const { groups, closer } = await scanCrops("photo.jpg", { view, fit: "cover", reticle, tap: { x: 10, y: 10 } });
		expect(groups.map((g) => g.length)).toEqual([4]);
		expect(saved.map((c) => c.side)).toEqual([180, 360, 750, 1500]);
		expect(closer).toBeUndefined();
	});

	it("a gallery photo is searched around its centre, and looked at whole as well", async () => {
		const { groups } = await scanCrops("photo.jpg", { view, fit: "contain" });
		expect(groups.map((g) => g.length)).toEqual([9, 1, 1, 1, 1]);
		expect(groups[4]).toEqual(["photo.jpg"]);
	});

	it("shrinks each crop for the model, never enlarges it, and keeps none in memory", async () => {
		const { release } = await scanCrops("photo.jpg", { view, fit: "cover", reticle: { ...reticle, side: 10 } });
		release();
		expect(saved[0]).toEqual({ side: 40, savedAs: 40 });
		expect(saved[11]).toEqual({ side: 3000, savedAs: 320 });
		expect(inMemory.images).toBe(0);
	});

	it("can look closer at one tile afterwards, as the photo stays open until it is released", async () => {
		const { closer, release } = await scanCrops("photo.jpg", { view, fit: "cover", reticle });
		saved.length = 0;
		expect(await closer!(4)).toHaveLength(5);
		expect(saved.map((c) => c.side)).toEqual([200, 200, 200, 200, 200]);
		expect(inMemory.images).toBe(1);
		release();
		expect(inMemory.images).toBe(0);
	});

	it("falls back to the whole photo when it can't be cropped", async () => {
		photo.broken = true;
		expect((await scanCrops("photo.jpg")).groups).toEqual([["photo.jpg"]]);
	});
});
