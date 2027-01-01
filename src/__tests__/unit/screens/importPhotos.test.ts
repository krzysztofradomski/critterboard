import * as FileSystem from "expo-file-system/legacy";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { model, classify, release } = vi.hoisted(() => ({
	model: { isReady: true, error: null as Error | null },
	classify: vi.fn<(frame: { groups: string[][] }, opts: object) => Promise<{ bugId: string; confidence: number }[]>>(),
	release: vi.fn(),
}));
vi.mock("react-native", async () => (await import("../../screen")).reactNative);
vi.mock("@/ai", () => ({
	USE_NATIVE_VISION: true,
	useExecutorchClassifier: () => ({ ...model, classify }),
}));
vi.mock("@/ai/scanCrops", () => ({ scanCrops: vi.fn(async (uri: string) => ({ groups: [[uri]], release })) }));
vi.mock("@/backend/sync", () => ({ syncCatches: vi.fn(async () => undefined) }));
vi.mock("@/lib/photos", async (original) => ({
	...(await original<object>()),
	keepPhoto: vi.fn(async (uri: string) => uri.replace("cache", "photos")),
}));
vi.mock("@/lib/haptics", () => ({ haptics: { select: vi.fn(), success: vi.fn(), tap: vi.fn() } }));
vi.mock("expo-file-system/legacy", () => ({
	documentDirectory: "file:///doc/",
	cacheDirectory: "file:///cache/",
	deleteAsync: vi.fn(async () => undefined),
}));

import { syncCatches } from "@/backend/sync";
import { t } from "@/i18n";
import { bugName } from "@/i18n/helpers";
import type { LibraryPhoto } from "@/navigation/routes";
import { ImportPhotos } from "@/screens/ImportPhotos";
import { useAppStore } from "@/store/useAppStore";
import { change, mount } from "../../mount";
import { button, parts, press, shows } from "../../screen";

const FRESH = useAppStore.getInitialState();
const say = (key: string, vars?: Record<string, string | number>) => t("en", key, vars);
const store = () => useAppStore.getState();
const top = () => store().stack[store().stack.length - 1]!.name;
const JULY = new Date(2026, 6, 14, 10).getTime();
const DAY = 86_400_000;

/** What the model says about each photo. */
const ANSWERS: Record<string, { bugId: string; confidence: number }[]> = {
	"file:///cache/lady.jpg": [{ bugId: "lady", confidence: 0.95 }],
	"file:///cache/lady2.jpg": [{ bugId: "lady", confidence: 0.9 }],
	"file:///cache/maybe.jpg": [{ bugId: "hcat", confidence: 0.5 }],
	"file:///cache/grass.jpg": [{ bugId: "mona", confidence: 0.05 }],
};
const photo = (name: string, at: number | null, place: LibraryPhoto["taken"]["place"] = null): LibraryPhoto => ({
	uri: `file:///cache/${name}.jpg`,
	taken: { at, place },
});

let screen: Awaited<ReturnType<typeof mount>>;
async function open(photos: LibraryPhoto[]) {
	store().go("importPhotos", { photos });
	screen = await mount(createElement(ImportPhotos));
	await vi.waitFor(() => expect(classify).toHaveBeenCalledTimes(model.isReady ? photos.length : 0));
	await change(() => undefined);
}

beforeEach(() => {
	vi.clearAllMocks();
	Object.assign(model, { isReady: true, error: null });
	classify.mockImplementation(async ({ groups }) => ANSWERS[groups[0]![0]!] ?? []);
	useAppStore.setState({ ...FRESH, profile: { ...FRESH.profile, networkOn: true } });
});
afterEach(() => screen.unmount());

describe("adding many photos at once", () => {
	it("names each one, ticks the sure ones, and adds them with their own day and place", async () => {
		await open([
			photo("lady", JULY, { lat: 50, lng: 19 }),
			photo("maybe", JULY),
			photo("grass", JULY),
			photo("lady2", JULY + DAY),
		]);
		expect(classify.mock.calls[0]![1]).toMatchObject({ at: { lat: 50, lng: 19 } });
		expect(release).toHaveBeenCalledTimes(4);
		expect(shows(bugName("en", "lady"))).toBe(true);
		expect(shows(say("importPhotos.none"))).toBe(true);

		const before = Date.now();
		await press(say("importPhotos.add", { n: 2 }));
		const log = store().catchLog;
		expect(log).toEqual([
			{ id: "lady", at: expect.any(Number), photoUri: "file:///photos/lady.jpg", takenAt: JULY, lat: 50, lng: 19 },
			{ id: "lady", at: log[0]!.at + 1, photoUri: "file:///photos/lady2.jpg", takenAt: JULY + DAY, again: true },
		]);
		expect(log[0]!.at).toBeGreaterThanOrEqual(before);
		expect(store().toast?.text).toBe(say("importPhotos.added", { n: 2, new: 1 }));
		expect(syncCatches).toHaveBeenCalledOnce();
		expect(top()).toBe("dex");
	});

	it("leaves an unsure one to the player, and a sure one can be left out", async () => {
		await open([photo("lady", JULY), photo("maybe", JULY)]);
		expect(button(say("importPhotos.add", { n: 1 }))).toBeDefined();
		await press(bugName("en", "hcat"));
		expect(button(say("importPhotos.add", { n: 2 }))).toBeDefined();
		await press(bugName("en", "lady"));
		await press(say("importPhotos.add", { n: 1 }));
		expect(store().catchLog.map((c) => c.id)).toEqual(["hcat"]);
	});

	it("says which are in the Dex already, and adds nothing when there is nothing to add", async () => {
		useAppStore.setState({ dex: new Set(["lady"]), catchLog: [{ id: "lady", at: JULY }] });
		await open([photo("lady", JULY), photo("grass", null)]);
		expect(shows(say("importPhotos.same"))).toBe(true);
		expect(button(say("importPhotos.add", { n: 0 }))?.disabled).toBe(true);
	});

	it("a photo that can't be read is one without a bug, and the rest go on", async () => {
		classify.mockRejectedValueOnce(new Error("unreadable"));
		await open([photo("maybe", JULY), photo("lady", JULY + DAY)]);
		expect(shows(say("importPhotos.none"))).toBe(true);
		expect(button(say("importPhotos.add", { n: 1 }))).toBeDefined();
	});

	it("waits for the model", async () => {
		model.isReady = false;
		await open([photo("lady", JULY)]);
		expect(shows(say("importPhotos.progress", { n: 1, total: 1 }))).toBe(true);
		model.isReady = true;
		await screen.update(createElement(ImportPhotos));
		await vi.waitFor(() => expect(button(say("importPhotos.add", { n: 1 }))).toBeDefined());
	});

	it("starts over when a pack update loads the model again, with every photo in the list once", async () => {
		await open([photo("lady", JULY), photo("maybe", JULY)]);
		for (const isReady of [false, true]) {
			model.isReady = isReady;
			await screen.update(createElement(ImportPhotos));
		}
		await vi.waitFor(() => expect(classify).toHaveBeenCalledTimes(4));
		await change(() => undefined);
		expect(parts("Image").map((p) => p.source)).toEqual([
			{ uri: "file:///cache/lady.jpg" },
			{ uri: "file:///cache/maybe.jpg" },
		]);
	});

	it("goes back to Scan, which says what to do, when the model can't be loaded", async () => {
		store().go("scan");
		model.isReady = false;
		await open([photo("lady", JULY)]);
		expect(top()).toBe("importPhotos");
		model.error = new Error("no file");
		await screen.update(createElement(ImportPhotos));
		expect(top()).toBe("scan");
	});

	it("lets go of the picker's copies when the player leaves", async () => {
		await open([photo("lady", JULY), { uri: "ph://original", taken: { at: null, place: null } }]);
		await screen.unmount();
		expect(vi.mocked(FileSystem.deleteAsync).mock.calls.map(([uri]) => uri)).toEqual(["file:///cache/lady.jpg"]);
	});
});
