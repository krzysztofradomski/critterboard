import { createRef } from "react";
import type { CameraRef } from "react-native-vision-camera";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FakeFrame = { orientation: string; convertCameraPointToFramePoint: (p: object) => object; dispose: () => void };
const { camera, crops } = vi.hoisted(() => ({
	camera: { onFrame: (_frame: object) => {}, busy: false },
	crops: [] as number[][],
}));
vi.mock("react-native-executorch", () => ({ ScalarType: { BYTE: "byte" } }));
vi.mock("react-native-worklets", () => ({
	scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
vi.mock("react-native-reanimated", async () => {
	const { useRef } = await import("react");
	return { useSharedValue: <T>(first: T) => useRef({ value: first }).current };
});
vi.mock("react-native-vision-camera", async () => {
	const { useRef } = await import("react");
	return {
		HybridFrameConverter: {
			convertFrameToImage: () => {
				const image = {
					crop: (...rect: number[]) => {
						crops.push(rect);
						return image;
					},
					rotate: () => image,
					resize: () => image,
					toRawPixelData: () => ({ buffer: new Uint8Array([3, 2, 1, 255]).buffer, pixelFormat: "BGRA" }),
				};
				return image;
			},
		},
		useAsyncRunner: () =>
			useRef({
				runAsync: (work: () => void) => {
					if (camera.busy) return false;
					work();
					return true;
				},
			}).current,
		useFrameOutput: ({ onFrame }: { onFrame: (frame: object) => void }) => {
			camera.onFrame = onFrame;
			return "output";
		},
	};
});

import { useLiveGuess } from "@/ai/useLiveGuess";
import type { Candidate } from "@/ai/vision";
import { change, mountHook } from "../../mount";

const LADY: Candidate = { bugId: "lady", confidence: 0.9 };
const classify = vi.fn<(frame: unknown, opts?: { topK?: number }) => Promise<Candidate[]>>();
const disposed = vi.fn();
/** A frame twice the size of the preview, turned so that its corners swap sides. */
const frame: FakeFrame = {
	orientation: "right",
	convertCameraPointToFramePoint: (p) => {
		const { x, y } = p as { x: number; y: number };
		return { x: 200 - x * 2, y: y * 2 };
	},
	dispose: disposed,
};

const cameraRef = createRef<CameraRef>();
const reticle = { x: 10, y: 20, width: 30, height: 40 };
const preview = (enabled: boolean) => ({ enabled, classify, cameraRef, reticle });
const openPreview = () => mountHook(useLiveGuess, preview(true));
let live: Awaited<ReturnType<typeof openPreview>>;
const nextFrame = () => change(() => camera.onFrame(frame));

beforeEach(async () => {
	vi.useFakeTimers({ now: 10_000 });
	vi.clearAllMocks();
	crops.length = 0;
	camera.busy = false;
	classify.mockReset().mockResolvedValue([LADY]);
	const mapping: Pick<CameraRef, "convertViewPointToCameraPoint"> = { convertViewPointToCameraPoint: (p) => p };
	cameraRef.current = mapping as CameraRef; // the hook uses nothing else of it
	live = await openPreview();
});
afterEach(async () => {
	await live.unmount();
	vi.useRealTimers();
});

describe("guessing while the camera is open", () => {
	it("looks at what is inside the reticle, twice a second at most", async () => {
		live.now.onPreviewStarted();
		await nextFrame();
		await nextFrame();
		expect(classify).toHaveBeenCalledOnce();
		expect(crops).toEqual([[120, 40, 180, 120]]);
		expect(classify.mock.lastCall![0]).toMatchObject({ dataPtr: new Uint8Array([1, 2, 3]) });
		expect(live.now.guess).toEqual(LADY);

		vi.advanceTimersByTime(500);
		await nextFrame();
		expect(classify).toHaveBeenCalledTimes(2);
		expect(disposed).toHaveBeenCalledTimes(3); // a frame that is kept would freeze the camera
	});

	it("waits until the preview runs", async () => {
		cameraRef.current = null;
		live.now.onPreviewStarted();
		await nextFrame();
		expect(classify).not.toHaveBeenCalled();
		expect(disposed).toHaveBeenCalledOnce();
	});

	it("skips a frame while the previous one is still being cut out", async () => {
		live.now.onPreviewStarted();
		camera.busy = true;
		await nextFrame();
		expect(classify).not.toHaveBeenCalled();
		expect(disposed).toHaveBeenCalledOnce();
	});

	it("runs one guess at a time, and a photo waits for it", async () => {
		let answer = (_c: Candidate[]) => {};
		classify.mockImplementation(
			() =>
				new Promise((resolve) => {
					answer = resolve;
				}),
		);
		live.now.onPreviewStarted();
		await nextFrame();
		vi.advanceTimersByTime(500);
		await nextFrame();
		expect(classify).toHaveBeenCalledOnce();
		const free = vi.fn();
		void live.now.idle().then(free);
		await change(() => undefined);
		expect(free).not.toHaveBeenCalled();
		await change(() => answer([]));
		expect(free).toHaveBeenCalledOnce();
		expect(live.now.guess).toBeNull();
	});

	it("stops, and forgets its guess, once a photo is being analysed", async () => {
		live.now.onPreviewStarted();
		await nextFrame();
		await live.update(preview(false));
		expect(live.now.guess).toBeNull();
		vi.advanceTimersByTime(500);
		await nextFrame();
		expect(classify).toHaveBeenCalledOnce();
	});

	it("carries on after a guess that failed", async () => {
		classify.mockRejectedValueOnce(new Error("model busy"));
		live.now.onPreviewStarted();
		await nextFrame();
		vi.advanceTimersByTime(500);
		await nextFrame();
		expect(live.now.guess).toEqual(LADY);
	});
});
