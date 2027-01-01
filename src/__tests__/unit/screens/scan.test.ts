import * as ImagePicker from "expo-image-picker";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The phone's camera and model, as this test sets them up. */
const { phone, capture, classify, focusTo, requestPermission } = vi.hoisted(() => ({
	phone: {
		allowed: true,
		mayAsk: true,
		model: { isReady: true, error: null as Error | null, downloadProgress: 1 },
		guess: null as { bugId: string; confidence: number } | null,
	},
	capture: vi.fn<() => Promise<{ filePath: string }>>(),
	classify: vi.fn<(frame: unknown, opts: { topK?: number }) => Promise<{ bugId: string; confidence: number }[]>>(),
	focusTo: vi.fn(async (_point: object) => undefined),
	requestPermission: vi.fn(),
}));

vi.mock("react-native", async () => (await import("../../screen")).reactNative);
vi.mock("react-native-vision-camera", async () => {
	const { useImperativeHandle } = await import("react");
	const { reactNative } = await import("../../screen");
	const device = {
		physicalDevices: [{ type: "ultra-wide-angle" }],
		zoomLensSwitchFactors: [2],
		minZoom: 1,
		maxZoom: 12,
		supportsFocusMetering: true,
	};
	return {
		Camera: ({ ref, ...props }: { ref: React.Ref<object> }) => {
			useImperativeHandle(ref, () => ({ focusTo }));
			return reactNative.Image({ ...props, camera: true });
		},
		useCameraDevice: () => device,
		useCameraPermission: () => ({
			hasPermission: phone.allowed,
			canRequestPermission: phone.mayAsk,
			requestPermission,
		}),
		usePhotoOutput: () => ({ capturePhotoToFile: capture }),
	};
});
vi.mock("expo-file-system/legacy", () => ({ documentDirectory: "file:///doc/" }));
vi.mock("expo-image-picker", () => ({ launchImageLibraryAsync: vi.fn() }));
vi.mock("@/ai", () => ({
	USE_NATIVE_VISION: true,
	useExecutorchClassifier: () => ({ ...phone.model, classify }),
	vision: undefined,
}));
const release = vi.hoisted(() => vi.fn());
vi.mock("@/ai/scanCrops", () => ({ scanCrops: vi.fn(async (uri: string) => ({ groups: [[uri]], release })) }));
const roughPosition = vi.hoisted(() => vi.fn<() => Promise<{ lat: number; lng: number } | null>>());
vi.mock("@/lib/roughPosition", async (original) => ({ ...(await original<object>()), roughPosition }));
vi.mock("expo-location", () => ({}));
vi.mock("@/ai/useLiveGuess", () => ({
	useLiveGuess: () => ({ guess: phone.guess, onPreviewStarted: () => undefined, idle: async () => undefined }),
}));
vi.mock("@/components/CameraScene", () => ({ CameraScene: () => null })); // drawn with react-native-svg
vi.mock("@/components/PhotoTipsDialog", () => ({ PhotoTipsDialog: () => null }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/haptics", () => ({
	haptics: { tap: vi.fn(), select: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

import { scanCrops } from "@/ai/scanCrops";
import { findBug, mergeBugs } from "@/data/bugs";
import { t } from "@/i18n";
import { haptics } from "@/lib/haptics";
import { Scan } from "@/screens/Scan";
import { useAppStore } from "@/store/useAppStore";
import { change, mount } from "../../mount";
import { button, parts, press, shows } from "../../screen";

const FRESH = useAppStore.getInitialState();
const say = (key: string, vars?: Record<string, string | number>) => t("en", key, vars);
const top = () => {
	const { stack } = useAppStore.getState();
	return stack[stack.length - 1]!;
};
const camera = () => parts("Image").find((p) => p.camera);
const frozenPhoto = () => parts("Image").find((p) => !p.camera)?.source;

let screen: Awaited<ReturnType<typeof mount>>;
async function open() {
	screen = await mount(createElement(Scan));
	// The size of the preview, which the phone reports once it is drawn.
	const root = parts("View").find((p) => p.onLayout) as { onLayout: (e: object) => void };
	root.onLayout({ nativeEvent: { layout: { width: 400, height: 800 } } });
}
const redraw = () => screen.update(createElement(Scan));
/** Let the scan finish: a quick one still shows the photo for a moment. */
const finish = () => change(() => vi.advanceTimersByTimeAsync(700));

type Touch = { pageX: number; pageY: number };
/** Fingers on the preview; the handlers React Native would call, in its order. */
function fingers() {
	const root = parts("View").find((p) => p.onPanResponderGrant) as Record<string, (e: object, g: object) => void>;
	const at = (touches: Touch[]) => ({ nativeEvent: { touches } });
	return {
		tap: (x: number, y: number) =>
			change(() => {
				root.onPanResponderGrant!(at([{ pageX: x, pageY: y }]), {});
				root.onPanResponderRelease!(at([]), { x0: x, y0: y });
			}),
		drag: (x: number, y: number, dy: number) =>
			change(() => {
				root.onPanResponderGrant!(at([{ pageX: x, pageY: y }]), {});
				root.onPanResponderMove!(at([{ pageX: x, pageY: y + dy }]), { dx: 0, dy });
				root.onPanResponderRelease!(at([]), { x0: x, y0: y });
			}),
		pinch: (from: number, to: number) =>
			change(() => {
				const apart = (d: number) => at([0, d].map((pageX) => ({ pageX, pageY: 0 })));
				root.onPanResponderGrant!(at([{ pageX: 0, pageY: 0 }]), {});
				root.onPanResponderStart!(apart(from), {});
				root.onPanResponderMove!(apart(from), { dx: 0, dy: 0 });
				root.onPanResponderMove!(apart(to), { dx: 0, dy: 0 });
				root.onPanResponderRelease!(at([]), { x0: 0, y0: 400 });
			}),
	};
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"] });
	vi.clearAllMocks();
	Object.assign(phone, {
		allowed: true,
		mayAsk: true,
		model: { isReady: true, error: null, downloadProgress: 1 },
		guess: null,
	});
	capture.mockReset().mockResolvedValue({ filePath: "/tmp/shot.jpg" });
	classify.mockReset().mockResolvedValue([{ bugId: "lady", confidence: 0.92 }]);
	roughPosition.mockReset().mockResolvedValue(null);
	useAppStore.setState({ ...FRESH, activeRegion: "eu", installedRegions: ["eu"] });
	useAppStore.getState().go("scan");
});
afterEach(async () => {
	await screen.unmount();
	vi.useRealTimers();
});

describe("taking a photo", () => {
	it("freezes it, looks inside the reticle, and opens the species it is sure of", async () => {
		await open();
		await press(say("scan.takePhoto"));
		expect(frozenPhoto()).toEqual({ uri: "file:///tmp/shot.jpg" });
		expect(shows(say("scan.analyzing"))).toBe(true);
		expect(camera()?.isActive).toBe(false);
		expect(scanCrops).toHaveBeenCalledWith("file:///tmp/shot.jpg", {
			view: { width: 400, height: 800 },
			fit: "cover",
			reticle: { cx: 200, cy: 368, side: 220 },
		});
		await finish();
		expect(top()).toMatchObject({ name: "result", params: { id: "lady", conf: 92, photoUri: "file:///tmp/shot.jpg" } });
		expect(haptics.success).toHaveBeenCalledOnce();
		expect(useAppStore.getState().lastPhotoUri).toBe("file:///tmp/shot.jpg");
	});

	it.each([
		[
			"asks which one when two are close",
			[
				["lady", 0.5],
				["harl", 0.45],
			],
			"disambiguate",
		],
		["says it found nothing when it isn't sure of any", [["lady", 0.1]], "nomatch"],
	] as const)("%s", async (_label, guesses, screenName) => {
		classify.mockResolvedValue(guesses.map(([bugId, confidence]) => ({ bugId, confidence })));
		await open();
		await press(say("scan.takePhoto"));
		await finish();
		expect(top().name).toBe(screenName);
	});

	it("adds up every score, not only the best three, to say which group it is", async () => {
		const spiders = ["a", "b", "c", "d", "e"].map((id) => ({
			...findBug("lady")!,
			id: `spider-${id}`,
			latin: `${id} spider`,
			facts: { fa: "Salticidae", o: "Araneae" },
		}));
		mergeBugs(spiders);
		// Like the model: as many of the best as it is asked for.
		classify.mockImplementation(async (_frame, { topK }) =>
			spiders.map((b) => ({ bugId: b.id, confidence: 0.18 })).slice(0, topK),
		);
		await open();
		await press(say("scan.takePhoto"));
		await finish();
		expect(top().params).toMatchObject({
			top3: ["spider-a", "spider-b", "spider-c"],
			wider: { level: "family", latin: "Salticidae" },
		});
	});

	it("that can't be read ends as nothing found, not as a crash", async () => {
		classify.mockRejectedValue(new Error("model failed"));
		await open();
		await press(say("scan.takePhoto"));
		await finish();
		expect(top().name).toBe("nomatch");
	});

	it("tells the model where the phone is, and lets go of the photo afterwards, also when it fails", async () => {
		roughPosition.mockResolvedValue({ lat: 52.2, lng: 21 });
		classify.mockRejectedValue(new Error("model failed"));
		await open();
		await press(say("scan.takePhoto"));
		await finish();
		expect(classify.mock.lastCall![1]).toMatchObject({ at: { lat: 52.2, lng: 21 } });
		expect(release).toHaveBeenCalledOnce();
	});

	it("takes one photo however often the button is pressed", async () => {
		await open();
		const shutter = button(say("scan.takePhoto"))!;
		await change(() => {
			shutter.onPress!();
			shutter.onPress!();
		});
		await finish();
		expect(capture).toHaveBeenCalledOnce();
	});

	it("doesn't pull the player back when they left before it was done", async () => {
		await open();
		await press(say("scan.takePhoto"));
		await change(() => useAppStore.getState().go("dex"));
		await finish();
		expect(top().name).toBe("dex");
	});
});

describe("tapping the preview", () => {
	it("once focuses there; twice snaps the bug under the finger", async () => {
		await open();
		await fingers().tap(100, 300);
		expect(focusTo).toHaveBeenCalledExactlyOnceWith({ x: 100, y: 300 });
		expect(capture).not.toHaveBeenCalled();
		await fingers().tap(104, 300);
		await finish();
		expect(capture).toHaveBeenCalledOnce();
		expect(vi.mocked(scanCrops).mock.lastCall![1]).toMatchObject({ tap: { x: 104, y: 300 } });
		expect(top().name).toBe("result");
	});

	it("does nothing on the bars at the top and the bottom, or when the finger moves", async () => {
		await open();
		await fingers().tap(100, 50);
		await fingers().tap(100, 750);
		await fingers().drag(100, 300, 40);
		expect(focusTo).not.toHaveBeenCalled();
	});

	it("with two fingers zooms, within what the camera can do, and the chip resets it", async () => {
		await open();
		expect(camera()?.zoom).toBe(2); // 1× is the main lens; the ultra-wide one starts at 1
		await fingers().pinch(100, 200);
		expect(camera()?.zoom).toBe(4);
		await fingers().pinch(10, 900);
		expect(camera()?.zoom).toBe(12);
		await press(say("scan.zoomLevel", { zoom: "6" }));
		expect(camera()?.zoom).toBe(2);
	});
});

describe("the live guess", () => {
	const guess = async (confidence: number) => {
		phone.guess = { bugId: "lady", confidence };
		await redraw();
	};

	it("snaps by itself once the same species is sure twice in a row", async () => {
		await open();
		await guess(0.5);
		expect(shows("50%")).toBe(true);
		await guess(0.9);
		expect(capture).not.toHaveBeenCalled();
		await guess(0.91);
		expect(capture).toHaveBeenCalledOnce();
		await finish();
	});

	it("never snaps by itself for a player who aims by hand", async () => {
		await open();
		await fingers().tap(100, 300);
		await guess(0.9);
		await guess(0.91);
		expect(capture).not.toHaveBeenCalled();
	});
});

describe("choosing a photo from the gallery", () => {
	const pick = (result: Partial<ImagePicker.ImagePickerResult>) =>
		vi.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue(result as ImagePicker.ImagePickerResult);

	it("searches the whole of it, as there was no reticle to aim with", async () => {
		pick({ canceled: false, assets: [{ uri: "file:///gallery.jpg", width: 1, height: 1 }] });
		await open();
		await press(say("scan.fromGallery"));
		expect(scanCrops).toHaveBeenCalledWith("file:///gallery.jpg", {
			view: { width: 400, height: 800 },
			fit: "contain",
		});
		await finish();
		expect(top()).toMatchObject({ name: "result", params: { photoUri: "file:///gallery.jpg" } });
	});

	it("goes by where that photo was taken, not by where the phone is now", async () => {
		roughPosition.mockResolvedValue({ lat: 52.2, lng: 21 });
		const exif = { GPSLatitude: 40.7, GPSLatitudeRef: "N", GPSLongitude: 74, GPSLongitudeRef: "W" };
		await open();
		for (const [asset, at] of [
			[{ exif }, { lat: 40.7, lng: -74 }],
			[{ exif: {} }, null],
			[{}, null],
		] as const) {
			useAppStore.getState().go("scan");
			pick({ canceled: false, assets: [{ uri: "file:///gallery.jpg", width: 1, height: 1, ...asset }] });
			await screen.unmount();
			await open();
			await press(say("scan.fromGallery"));
			expect(classify.mock.lastCall![1]).toMatchObject({ at });
			await finish();
			expect(top().params).toMatchObject({ taken: { at: null, place: at } });
		}
	});

	it("passes on when the photo was taken; a photo taken now has no such date", async () => {
		const exif = { DateTimeOriginal: "2026:07:14 10:00:00" };
		pick({ canceled: false, assets: [{ uri: "file:///gallery.jpg", width: 1, height: 1, exif }] });
		await open();
		await press(say("scan.fromGallery"));
		await finish();
		expect(top().params).toMatchObject({ taken: { at: new Date(2026, 6, 14, 10).getTime(), place: null } });

		await screen.unmount();
		useAppStore.getState().go("scan");
		await open();
		await press(say("scan.takePhoto"));
		await finish();
		expect(top().params).not.toHaveProperty("taken");
	});

	it("several at once are looked at on their own screen, with the model free for them", async () => {
		const exif = { DateTimeOriginal: "2026:07:14 10:00:00" };
		pick({
			canceled: false,
			assets: [
				{ uri: "file:///a.jpg", width: 1, height: 1, exif },
				{ uri: "file:///b.jpg", width: 1, height: 1 },
			],
		});
		await open();
		await press(say("scan.fromGallery"));
		expect(classify).not.toHaveBeenCalled();
		expect(top()).toEqual({
			name: "importPhotos",
			params: {
				photos: [
					{ uri: "file:///a.jpg", taken: { at: new Date(2026, 6, 14, 10).getTime(), place: null } },
					{ uri: "file:///b.jpg", taken: { at: null, place: null } },
				],
			},
		});
	});

	it("opens by itself when the player came to add photos, once the model is ready", async () => {
		pick({ canceled: true, assets: null });
		phone.model = { isReady: false, error: null, downloadProgress: 0.4 };
		useAppStore.getState().go("scan", { gallery: true });
		await open();
		expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
		phone.model = { isReady: true, error: null, downloadProgress: 1 };
		await redraw();
		await redraw();
		expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledOnce();

		// Scan isn't kept: coming back to it from the photos must not open the picker again.
		await screen.unmount();
		await open();
		await redraw();
		expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledOnce();
	});

	it("goes back to the camera when none was chosen", async () => {
		pick({ canceled: true, assets: null });
		await open();
		await press(say("scan.fromGallery"));
		expect(classify).not.toHaveBeenCalled();
		await press(say("scan.takePhoto"));
		expect(capture).toHaveBeenCalledOnce();
		await finish();
	});

	it("says so when the gallery can't be opened", async () => {
		vi.mocked(ImagePicker.launchImageLibraryAsync).mockRejectedValue(new Error("no gallery"));
		await open();
		await press(say("scan.fromGallery"));
		expect(useAppStore.getState().toast?.text).toBe(say("scan.galleryFailed"));
	});
});

describe("when the phone isn't ready to scan", () => {
	it("asks for the camera, or sends the player to the phone's settings once refused", async () => {
		phone.allowed = false;
		await open();
		expect(camera()).toBeUndefined();
		await press(say("scan.allowCamera"));
		expect(requestPermission).toHaveBeenCalledOnce();
		phone.mayAsk = false;
		await redraw();
		expect(shows(say("scan.permissionDenied"))).toBe(true);
		expect(button(say("permissions.openSettings"))).toBeDefined();
	});

	it("without a species pack takes no photo, and leads to the packs", async () => {
		useAppStore.setState({ activeRegion: null });
		await open();
		await press(say("scan.takePhoto"));
		await press(say("scan.fromGallery"));
		expect(capture).not.toHaveBeenCalled();
		expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
		await press(say("scan.needPackCta"));
		expect(top()).toMatchObject({ name: "me", params: { sub: "settings" } });
	});

	it("with the pack's model file gone leads to the region, to download it again", async () => {
		phone.model = { isReady: false, error: new Error("no file"), downloadProgress: 0 };
		await open();
		await press(say("scan.takePhoto"));
		expect(capture).not.toHaveBeenCalled();
		await press(say("scan.modelMissingCta"));
		expect(top()).toMatchObject({ name: "region", params: { id: "eu" } });
	});

	it("says the model is still loading instead of guessing", async () => {
		phone.model = { isReady: false, error: null, downloadProgress: 0.4 };
		await open();
		expect(shows(say("scan.modelFetching", { pct: 40 }))).toBe(true);
		await press(say("scan.takePhoto"));
		expect(useAppStore.getState().toast?.text).toBe(say("scan.modelNotReady"));
		expect(top().name).toBe("scan");
		expect(classify).not.toHaveBeenCalled();
	});
});
