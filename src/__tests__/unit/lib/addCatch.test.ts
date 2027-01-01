import * as Location from "expo-location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("zustand/middleware", async (importOriginal) => {
	const mod = await importOriginal<typeof import("zustand/middleware")>();
	return { ...mod, persist: (fn: unknown) => fn };
});
vi.mock("expo-location", () => ({
	Accuracy: { Balanced: 3 },
	getForegroundPermissionsAsync: vi.fn(),
	getCurrentPositionAsync: vi.fn(),
}));
vi.mock("@/lib/haptics", () => ({ haptics: { success: vi.fn() } }));
vi.mock("@/lib/shareTraining", () => ({ shareForTraining: vi.fn(async () => undefined) }));
vi.mock("@/backend/hooks", () => ({ usePublishCatch: vi.fn() }));

import { findBug } from "@/data/bugs";
import { shareForTraining } from "@/lib/shareTraining";
import { type AddCatchOpts, addCatch } from "@/lib/useAddCatch";
import { useAppStore } from "@/store/useAppStore";

const LADY = findBug("lady")!;
const NOW = new Date("2026-07-15T12:00").getTime();
const publish = vi.fn();
const add = (opts?: AddCatchOpts, photo: string | null = "file:///cache/a.jpg") =>
	addCatch(LADY, photo, opts, { t: (k) => k, publish });
const state = () => useAppStore.getState();
const top = () => state().stack[state().stack.length - 1]!.name;

/** The phone's position arrives after `ms`. */
function locate(ms: number) {
	vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({
		granted: true,
	} as Location.LocationPermissionResponse);
	vi.mocked(Location.getCurrentPositionAsync).mockImplementation(
		() =>
			new Promise((resolve) =>
				setTimeout(() => resolve({ coords: { latitude: 50, longitude: 19 } } as Location.LocationObject), ms),
			),
	);
}

beforeEach(() => {
	vi.useFakeTimers({ now: NOW });
	vi.clearAllMocks();
	locate(1000);
	useAppStore.setState((s) => ({
		stack: [{ name: "home", params: undefined }],
		dex: new Set(),
		catchLog: [],
		activityLog: [],
		profile: { ...s.profile, locationShareOn: true },
	}));
	state().go("result", { id: "lady" });
});
afterEach(async () => {
	await vi.runAllTimersAsync();
	vi.useRealTimers();
});

describe("adding a scanned bug to the Dex", () => {
	it("saves it at once and pins it when the position arrives", async () => {
		add();
		await vi.advanceTimersByTimeAsync(0);
		expect(state().catchLog).toEqual([{ id: "lady", at: NOW, photoUri: "file:///cache/a.jpg" }]);
		expect(publish).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1000);
		expect(state().catchLog).toEqual([{ id: "lady", at: NOW, photoUri: "file:///cache/a.jpg", lat: 50, lng: 19 }]);
		expect(publish).toHaveBeenCalledExactlyOnceWith("lady", NOW, 50, 19);
	});

	it("a second tap adds nothing", async () => {
		add();
		add();
		await vi.advanceTimersByTimeAsync(5000);
		expect(state().catchLog).toHaveLength(1);
		expect(publish).toHaveBeenCalledOnce();
	});

	it("doesn't wait for a slow position, and doesn't need one", async () => {
		locate(60_000);
		add();
		await vi.advanceTimersByTimeAsync(2500);
		expect(publish).toHaveBeenCalledExactlyOnceWith("lady", NOW, undefined, undefined);

		publish.mockClear();
		vi.mocked(Location.getForegroundPermissionsAsync).mockRejectedValue(new Error("no location service"));
		add();
		await vi.advanceTimersByTimeAsync(0);
		expect(publish).toHaveBeenCalledOnce();
	});

	it("publishes the place only for players who share it, but keeps it on the phone", async () => {
		useAppStore.setState((s) => ({ profile: { ...s.profile, locationShareOn: false } }));
		add();
		await vi.advanceTimersByTimeAsync(1000);
		expect(publish).toHaveBeenCalledExactlyOnceWith("lady", NOW, undefined, undefined);
		expect(state().catchLog[0]).toMatchObject({ lat: 50, lng: 19 });
	});

	it("doesn't publish a catch removed again before the position arrived", async () => {
		add();
		await vi.advanceTimersByTimeAsync(0);
		await state().removeFromDex("lady");
		await vi.advanceTimersByTimeAsync(5000);
		expect(publish).not.toHaveBeenCalled();
		expect(state().catchLog).toEqual([]);
	});

	it("a self-named species is marked, shared for training if asked, and never published", async () => {
		add({ source: "manual", name: "Biedronka", share: { kind: "manual" } });
		await vi.advanceTimersByTimeAsync(5000);
		expect(state().catchLog[0]?.source).toBe("manual");
		expect(shareForTraining).toHaveBeenCalledWith(expect.objectContaining({ bugId: "lady", kind: "manual" }));
		expect(publish).not.toHaveBeenCalled();
	});

	it("a photo from the library keeps its own date and place, and its place is never published", async () => {
		const taken = { at: NOW - 30 * 86_400_000, place: { lat: 40, lng: -3 } };
		add({ taken });
		await vi.advanceTimersByTimeAsync(0);
		expect(state().catchLog).toEqual([
			{ id: "lady", at: NOW, photoUri: "file:///cache/a.jpg", takenAt: taken.at, lat: 40, lng: -3 },
		]);
		expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
		expect(publish).toHaveBeenCalledExactlyOnceWith("lady", NOW, undefined, undefined);
	});

	it("a library photo that says nothing gets neither today's date nor the phone's place", async () => {
		add({ taken: { at: null, place: null } });
		await vi.advanceTimersByTimeAsync(5000);
		expect(state().catchLog).toEqual([{ id: "lady", at: NOW, photoUri: "file:///cache/a.jpg", takenAt: null }]);
	});

	it("a species seen again says how often, and a photo of today counts as today", async () => {
		useAppStore.setState({ dex: new Set(["lady"]), catchLog: [{ id: "lady", at: NOW - 86_400_000 }] });
		add({ taken: { at: NOW - 60_000, place: null } });
		expect(state().toast?.text).toBe("result.againToast");
		await vi.advanceTimersByTimeAsync(0);
		expect(state().catchLog[1]).toEqual({ id: "lady", at: NOW, photoUri: "file:///cache/a.jpg", again: true });
	});

	it("goes to the Dex after the toast, unless the player already went elsewhere", async () => {
		add();
		await vi.advanceTimersByTimeAsync(900);
		expect(top()).toBe("dex");

		state().go("result", { id: "lady" });
		add();
		state().go("map");
		await vi.advanceTimersByTimeAsync(5000);
		expect(top()).toBe("map");
	});
});
