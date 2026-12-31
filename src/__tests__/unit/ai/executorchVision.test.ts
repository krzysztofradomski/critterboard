import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Scores = Record<string, number>;
const { load } = vi.hoisted(() => ({
	load: vi.fn<
		(
			source: string,
			config: object,
			onProgress: (p: number) => void,
		) => Promise<{
			forward: (photo: string) => Promise<Scores>;
			delete: () => void;
		}>
	>(),
}));
vi.mock("react-native-executorch", () => ({ ClassificationModule: { fromCustomModel: load } }));
vi.mock("expo-image-manipulator", () => ({}));

import {
	type ExecutorchClassifierConfig,
	isVisionModelLoaded,
	unloadVisionModel,
	useExecutorchClassifier,
} from "@/ai/executorchVision";
import { change, mountHook } from "../../mount";

const LABELS = { "Coccinella septempunctata": 0, "Apis mellifera": 1, "Nobody knows": 2 };
const EU = { modelSource: "eu.pte", labelMap: LABELS };
const freed = vi.fn();
const forward = vi.fn<(photo: string) => Promise<Scores>>();

const mountScan = (config: ExecutorchClassifierConfig) => mountHook(useExecutorchClassifier, config);
let scan: Awaited<ReturnType<typeof mountScan>>;
const open = async (config: ExecutorchClassifierConfig) => {
	scan = await mountScan(config);
};

beforeEach(() => {
	vi.useFakeTimers();
	load.mockReset().mockResolvedValue({ forward, delete: freed });
	forward.mockReset();
	freed.mockReset();
});
afterEach(async () => {
	await scan.unmount();
	unloadVisionModel();
	vi.useRealTimers();
});

describe("the species model", () => {
	it("loads when Scan opens and is kept for a minute after it closes, so coming back is instant", async () => {
		await open(EU);
		expect(scan.now.isReady).toBe(true);
		await scan.unmount();
		await vi.advanceTimersByTimeAsync(59_000);
		await open(EU);
		expect(load).toHaveBeenCalledOnce();

		await scan.unmount();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(freed).toHaveBeenCalledOnce();
		expect(isVisionModelLoaded()).toBe(false);
	});

	it("is not loaded without a pack, and guesses nothing", async () => {
		await open({ ...EU, modelSource: null });
		expect(load).not.toHaveBeenCalled();
		expect(scan.now.isReady).toBe(false);
		expect(await scan.now.classify("photo.jpg")).toEqual([]);
	});

	it("is replaced when the player switches region, and the old one's memory is freed", async () => {
		await open(EU);
		await scan.update({ modelSource: "na.pte", labelMap: LABELS });
		expect(load.mock.calls.map(([source]) => source)).toEqual(["eu.pte", "na.pte"]);
		expect(freed).toHaveBeenCalledOnce();
		expect(scan.now.isReady).toBe(true);
	});

	it("shows how far loading is, and not after the screen is gone", async () => {
		let finish = () => {};
		load.mockImplementation(
			() =>
				new Promise((resolve) => {
					finish = () => resolve({ forward, delete: freed });
				}),
		);
		await open(EU);
		await change(() => load.mock.lastCall![2](0.5));
		expect(scan.now).toMatchObject({ isReady: false, downloadProgress: 0.5 });
		await change(() => finish());
		expect(scan.now).toMatchObject({ isReady: true, downloadProgress: 1 });
	});

	it("that fails to load says so, and is tried again on the next visit", async () => {
		load.mockRejectedValueOnce("file is missing");
		await open(EU);
		expect(scan.now.error?.message).toBe("file is missing");
		await scan.unmount();
		await open(EU);
		expect(scan.now).toMatchObject({ isReady: true, error: null });
	});
});

describe("what the model says about a photo", () => {
	it("is the best guesses first, by the app's own species ids, without labels it doesn't know", async () => {
		forward.mockResolvedValue({
			"Apis mellifera": 0.2,
			"Nobody knows": 0.3,
			"Coccinella septempunctata": 0.5,
		});
		await open(EU);
		expect((await scan.now.classify("photo.jpg")).map((c) => c.bugId)).toEqual(["lady", "hcat"]);
		expect((await scan.now.classify("photo.jpg", { topK: 1 })).map((c) => c.bugId)).toEqual(["lady"]);
	});

	it("comes from the surest crop of each group", async () => {
		const byCrop: Record<string, Scores> = {
			blurred: { "Apis mellifera": 0.4, "Coccinella septempunctata": 0.3 },
			sharp: { "Apis mellifera": 0.1, "Coccinella septempunctata": 0.9 },
		};
		forward.mockImplementation(async (crop) => byCrop[crop]!);
		await open(EU);
		const [top] = await scan.now.classify([["blurred", "sharp"]]);
		expect(top).toEqual({ bugId: "lady", confidence: 0.9 });
	});

	describe("when it may look closer at a tile", () => {
		const closer = vi.fn(async (tile: number) => [`closer${tile}`]);
		const frame = { groups: [["empty", "found"], ["centre"]], closer, release: () => undefined };
		const scores = (lady: number) => ({ "Coccinella septempunctata": lady, "Apis mellifera": 0.05 });
		const sees = (found: number) =>
			forward.mockImplementation(async (crop) =>
				scores({ empty: 0.1, found, centre: 0.1, closer1: 0.95 }[crop as "empty"]!),
			);
		beforeEach(() => closer.mockClear());

		it("does so at the surest one when even that is unsure, and counts what it finds as one more tile", async () => {
			sees(0.79);
			await open(EU);
			const [top] = await scan.now.classify(frame);
			expect(closer).toHaveBeenCalledExactlyOnceWith(1);
			expect(top!.bugId).toBe("lady");
			expect(top!.confidence).toBeCloseTo((0.95 ** 2 + 0.1 ** 2) / 1.05);
		});

		it("doesn't when a tile is sure already", async () => {
			sees(0.8);
			await open(EU);
			await scan.now.classify(frame);
			expect(closer).not.toHaveBeenCalled();
		});

		it("goes on without it when the closer crops can't be made", async () => {
			sees(0.5);
			closer.mockRejectedValueOnce(new Error("no memory"));
			await open(EU);
			expect((await scan.now.classify(frame))[0]!.bugId).toBe("lady");
		});

		it("goes on without it when the model fails on the closer crops", async () => {
			sees(0.5);
			const seen = forward.getMockImplementation()!;
			forward.mockImplementation(async (crop) => {
				if (crop === "closer1") throw new Error("no memory");
				return seen(crop);
			});
			await open(EU);
			expect((await scan.now.classify(frame))[0]!.bugId).toBe("lady");
		});
	});

	it("holds back what isn't seen where the photo was taken", async () => {
		forward.mockResolvedValue({ "Apis mellifera": 0.6, "Coccinella septempunctata": 0.4 });
		await open({ ...EU, places: { default: "}}}", cells: { "8144": "}#}" } } });
		expect((await scan.now.classify("photo.jpg"))[0]!.bugId).toBe("hcat");
		expect((await scan.now.classify("photo.jpg", { at: { lat: 52.2, lng: 21 } }))[0]!.bugId).toBe("lady");
	});
});
