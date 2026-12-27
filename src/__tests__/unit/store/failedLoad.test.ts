import AsyncStorage from "@react-native-async-storage/async-storage";
import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "critterboard:v1";
const BACKUP_KEY = "critterboard:v1:unreadable";
const SAVED = JSON.stringify({
	state: {
		dex: ["hcat"],
		persona: "larva",
		profile: { name: "ana", networkOn: false, leaderboardOn: true, locationShareOn: false },
		hasOnboarded: true,
		catchLog: [{ id: "hcat", at: 1 }],
	},
	version: 0,
});

/** What is on the disk, and whether reading the app's state fails right now. */
const disk = new Map<string, string>();
let readFails = false;

async function launch() {
	vi.resetModules();
	const mod = await import("@/store/useAppStore");
	await vi.waitFor(() => {
		const s = mod.useAppStore.getState();
		expect(s.hydrated || s.loadFailed).toBe(true);
	});
	return mod;
}

beforeEach(() => {
	disk.clear();
	readFails = false;
	vi.mocked(AsyncStorage.getItem).mockImplementation(async (k) => {
		if (readFails && k === KEY) throw new Error("Row too big to fit into CursorWindow");
		return disk.get(k) ?? null;
	});
	vi.mocked(AsyncStorage.setItem).mockImplementation(async (k, v) => void disk.set(k, v));
	vi.mocked(AsyncStorage.removeItem).mockImplementation(async (k) => void disk.delete(k));
});

describe("saved state that can't be read at launch", () => {
	it("stays on the disk untouched, and a retry loads it", async () => {
		disk.set(KEY, SAVED);
		readFails = true;
		const { useAppStore, flushPersistedState } = await launch();
		expect(useAppStore.getState()).toMatchObject({ hydrated: false, loadFailed: true });
		useAppStore.getState().setLanguage("de"); // the launch-time language guess
		await flushPersistedState();
		expect(disk.get(KEY)).toBe(SAVED);

		readFails = false;
		await useAppStore.persist.rehydrate();
		const s = useAppStore.getState();
		expect(s).toMatchObject({ hydrated: true, loadFailed: false, stack: [{ name: "home" }] });
		expect([...s.dex]).toEqual(["hcat"]);
	});

	it("is set aside when the player starts over, and saving works again", async () => {
		disk.set(KEY, "{ not json");
		const { useAppStore, flushPersistedState } = await launch();
		expect(useAppStore.getState().loadFailed).toBe(true);
		expect(disk.get(KEY)).toBe("{ not json");

		await useAppStore.getState().startFresh();
		expect(useAppStore.getState()).toMatchObject({ hydrated: true, loadFailed: false });
		expect(disk.get(BACKUP_KEY)).toBe("{ not json");
		useAppStore.getState().catchBug("lady");
		await flushPersistedState();
		expect(JSON.parse(disk.get(KEY)!).state.dex).toEqual(["lady"]);

		await useAppStore.getState().wipeAll();
		expect(disk.has(BACKUP_KEY)).toBe(false);
	});

	it("a first launch with nothing saved is not a failure", async () => {
		const { useAppStore } = await launch();
		expect(useAppStore.getState()).toMatchObject({ hydrated: true, loadFailed: false });
	});
});
