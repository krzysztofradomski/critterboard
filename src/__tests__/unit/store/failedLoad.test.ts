import AsyncStorage from "@react-native-async-storage/async-storage";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { DOC, photos } = vi.hoisted(() => ({ DOC: "file:///app/Documents/", photos: new Set<string>() }));
vi.mock("expo-file-system/legacy", () => ({
	documentDirectory: DOC,
	getInfoAsync: async () => ({ exists: false }),
	readDirectoryAsync: async () => [...photos],
	deleteAsync: async (uri: string) => void photos.delete(uri.slice(`${DOC}photos/`.length)),
}));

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
/** Whether writing the set-aside copy fails (a full disk). */
let setAsideFails = false;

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
	setAsideFails = false;
	photos.clear();
	vi.mocked(AsyncStorage.getItem).mockImplementation(async (k) => {
		if (readFails && k === KEY) throw new Error("Row too big to fit into CursorWindow");
		return disk.get(k) ?? null;
	});
	vi.mocked(AsyncStorage.setItem).mockImplementation(async (k, v) => {
		if (setAsideFails && k === BACKUP_KEY) throw new Error("disk full");
		disk.set(k, v);
	});
	vi.mocked(AsyncStorage.removeItem).mockImplementation(async (k) => void disk.delete(k));
});

describe("chats saved with the old search index next to them", () => {
	it("keep their messages, and the index is gone after the next save", async () => {
		const old = JSON.parse(SAVED);
		Object.assign(old.state, {
			chatThreads: { "larva::general": { messages: [{ who: "me", t: "hi" }], updatedAt: 5, summary: "Said hi." } },
			conversationMemory: [
				{ id: "5-a", threadId: "larva::general", who: "me", text: "hi", keywords: ["hi"], createdAt: 5 },
			],
		});
		disk.set(KEY, JSON.stringify(old));
		const { useAppStore, flushPersistedState } = await launch();
		expect(useAppStore.getState().chatThreads["larva::general"]?.messages).toEqual([{ who: "me", t: "hi" }]);
		useAppStore.getState().setPersona("larva");
		await flushPersistedState();
		const saved = JSON.parse(disk.get(KEY) ?? "null").state;
		expect(saved.chatThreads["larva::general"].messages).toHaveLength(1);
		expect(saved).not.toHaveProperty("conversationMemory");
	});
});

describe("quest rewards saved before quests reset", () => {
	it("become claims: the XP stays, also for a quest that was finished but not collected", async () => {
		const old = JSON.parse(SAVED);
		Object.assign(old.state, {
			questProgress: { q1: 3, q2: 1, q3: 0 },
			questCompletedAt: { q1: 10, q2: 20 },
			questClaimedAt: { q1: 15 },
		});
		disk.set(KEY, JSON.stringify(old));
		const { useAppStore, flushPersistedState } = await launch();
		const claims = [
			{ id: "q1", at: 15 },
			{ id: "q2", at: 20 },
		];
		expect(useAppStore.getState().questClaims).toEqual(claims);

		useAppStore.getState().setLanguage("de");
		await flushPersistedState();
		expect(JSON.parse(disk.get(KEY)!).state.questClaims).toEqual(claims);
		expect((await launch()).useAppStore.getState().questClaims).toEqual(claims);
	});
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

describe("photo cleanup at launch", () => {
	it("removes unused photos when a saved record was loaded", async () => {
		disk.set(KEY, SAVED);
		photos.add("100-a.jpg");
		const { sweepUnusedPhotos } = await launch();
		await sweepUnusedPhotos();
		expect([...photos]).toEqual([]);
	});

	it("keeps every photo when there was no saved record", async () => {
		photos.add("100-a.jpg");
		const first = await launch();
		await first.sweepUnusedPhotos();
		expect([...photos]).toEqual(["100-a.jpg"]);

		// The next launch does find a record: the new, empty one.
		first.useAppStore.getState().setLanguage("de");
		await first.flushPersistedState();
		const second = await launch();
		await second.sweepUnusedPhotos();
		expect([...photos]).toEqual(["100-a.jpg"]);
	});

	it("keeps the record and every photo when it was saved by a version this app doesn't know", async () => {
		const newer = JSON.stringify({ ...JSON.parse(SAVED), version: 1 });
		disk.set(KEY, newer);
		photos.add("a.jpg");
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { useAppStore, flushPersistedState, sweepUnusedPhotos } = await launch();
		expect(useAppStore.getState()).toMatchObject({ loadFailed: true, hydrated: false });
		useAppStore.getState().setPersona("larva");
		await flushPersistedState();
		await sweepUnusedPhotos();
		expect(disk.get(KEY)).toBe(newer);
		expect([...photos]).toEqual(["a.jpg"]);
		expect(await useAppStore.getState().startFresh()).toBe(true);
		expect(disk.get(BACKUP_KEY)).toBe(newer);
	});

	it("keeps every photo while the saved record can't be read", async () => {
		disk.set(KEY, SAVED);
		readFails = true;
		photos.add("100-a.jpg");
		const { sweepUnusedPhotos } = await launch();
		await sweepUnusedPhotos();
		expect([...photos]).toEqual(["100-a.jpg"]);
	});

	it("leaves the set-aside record as it was, and keeps every photo on later launches", async () => {
		disk.set(KEY, "{ not json");
		photos.add("100-a.jpg");
		const first = await launch();
		expect(await first.useAppStore.getState().startFresh()).toBe(true);
		await first.sweepUnusedPhotos();
		expect(disk.get(BACKUP_KEY)).toBe("{ not json");
		first.useAppStore.getState().catchBug("lady");
		await first.flushPersistedState();

		const second = await launch();
		expect([...second.useAppStore.getState().dex]).toEqual(["lady"]);
		await second.sweepUnusedPhotos();
		expect([...photos]).toEqual(["100-a.jpg"]);
		expect(disk.get(BACKUP_KEY)).toBe("{ not json");
	});

	it("does not start over, or save anything, while the old record can't be read to set it aside", async () => {
		disk.set(KEY, SAVED);
		disk.set(BACKUP_KEY, "an earlier copy");
		readFails = true;
		const { useAppStore, flushPersistedState } = await launch();
		expect(await useAppStore.getState().startFresh()).toBe(false);
		expect(useAppStore.getState()).toMatchObject({ hydrated: false, loadFailed: true });
		useAppStore.getState().catchBug("lady");
		await flushPersistedState();
		expect(disk.get(KEY)).toBe(SAVED);
		expect(disk.get(BACKUP_KEY)).toBe("an earlier copy");
	});

	it("starting over a second time keeps the first set-aside record too", async () => {
		disk.set(KEY, "{ not json");
		disk.set(BACKUP_KEY, "an earlier copy");
		const { useAppStore } = await launch();
		expect(await useAppStore.getState().startFresh()).toBe(true);
		expect(disk.get(BACKUP_KEY)).toBe("an earlier copy\n{ not json");
	});

	it("does not start over, or save anything, when the old record can't be set aside", async () => {
		disk.set(KEY, "{ not json");
		setAsideFails = true;
		photos.add("100-a.jpg");
		const { useAppStore, flushPersistedState, sweepUnusedPhotos } = await launch();
		expect(await useAppStore.getState().startFresh()).toBe(false);
		expect(useAppStore.getState()).toMatchObject({ hydrated: false, loadFailed: true });
		useAppStore.getState().catchBug("lady");
		await flushPersistedState();
		await sweepUnusedPhotos();
		expect(disk.get(KEY)).toBe("{ not json");
		expect([...photos]).toEqual(["100-a.jpg"]);
	});
});

describe("the online account after starting over", () => {
	const account = { backendUserId: "old-user-id", backendSecret: "a".repeat(64) };
	/** A record cut off partway, as after a failed write. */
	const cutOff = (online: object) =>
		JSON.stringify({ state: { dex: ["hcat"], ...account, online, chatThreads: {} } }).slice(0, -10);

	async function startOverFrom(record: string) {
		disk.set(KEY, record);
		const { useAppStore } = await launch();
		expect(await useAppStore.getState().startFresh()).toBe(true);
		const { backend } = await import("@/backend");
		const { wipeEverything } = await import("@/backend/sync");
		const deletedAs: string[] = [];
		const deleteAccount = vi.spyOn(backend, "deleteAccount").mockImplementation(async () => {
			deletedAs.push(useAppStore.getState().backendUserId);
		});
		return { useAppStore, wipeEverything, deleteAccount, deletedAs };
	}

	it("is carried over, so wiping deletes it on the server", async () => {
		const { useAppStore, wipeEverything, deletedAs } = await startOverFrom(
			cutOff({ since: 1, hasData: true, uploaded: ["hcat:1"], hideOwed: true }),
		);
		expect(useAppStore.getState()).toMatchObject({ ...account, online: { hasData: true, hideOwed: true } });
		expect(useAppStore.getState().profile.networkOn).toBe(false);
		expect(await wipeEverything()).toBe("wiped");
		expect(deletedAs).toEqual(["old-user-id"]);
		expect(disk.has(BACKUP_KEY)).toBe(false);
	});

	it("nothing is wiped, and it is not forgotten, when the server can't be reached", async () => {
		const { useAppStore, wipeEverything, deleteAccount } = await startOverFrom(cutOff({ hasData: true }));
		deleteAccount.mockRejectedValue(new Error("offline"));
		expect(await wipeEverything()).toBe("offline");
		expect(useAppStore.getState()).toMatchObject({ ...account, online: { hasData: true } });
		expect(disk.has(BACKUP_KEY)).toBe(true);
	});

	it("a player who never went online needs no connection to wipe", async () => {
		const { wipeEverything, deleteAccount } = await startOverFrom(cutOff({ hasData: false }));
		expect(await wipeEverything()).toBe("wiped");
		expect(deleteAccount).not.toHaveBeenCalled();
	});

	it("is reported as possibly still online when it can't be recovered", async () => {
		const { wipeEverything, deleteAccount } = await startOverFrom("{ not json");
		expect(await wipeEverything()).toBe("wiped-online-unknown");
		expect(deleteAccount).not.toHaveBeenCalled();
	});
});
