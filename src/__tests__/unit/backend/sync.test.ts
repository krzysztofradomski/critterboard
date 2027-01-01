import { beforeEach, describe, expect, it, vi } from "vitest";

import { backend } from "@/backend";
import {
	catchKey,
	clearOnlineLocations,
	clearOnlinePin,
	deleteOnlineData,
	hideOnlineProfile,
	pendingCatches,
	publishCatch,
	settleOwedCleanups,
	syncCatches,
} from "@/backend/sync";
import type { CatchEvent } from "@/lib/streak";
import { EMPTY_ONLINE, useAppStore } from "@/store/useAppStore";

const log = (n: number, at0: number) =>
	Array.from({ length: n }, (_, i) => ({ id: `bug${i}`, at: at0 + i, lat: 50, lng: 19 }));

function setup(over: {
	catchLog: CatchEvent[];
	online?: Partial<typeof EMPTY_ONLINE>;
	networkOn?: boolean;
	share?: boolean;
}) {
	useAppStore.setState({
		catchLog: over.catchLog,
		online: { ...EMPTY_ONLINE, ...over.online },
		syncStatus: { phase: "idle", done: 0, total: 0 },
		profile: {
			...useAppStore.getState().profile,
			networkOn: over.networkOn ?? true,
			locationShareOn: over.share ?? false,
		},
	});
}

beforeEach(() => vi.restoreAllMocks());

describe("pendingCatches", () => {
	it("never uploads a species the player named themselves", () => {
		setup({
			catchLog: [
				{ id: "lady", at: 9_000, source: "manual" },
				{ id: "hcat", at: 9_100 },
			],
			online: { since: 5_000 },
		});
		expect(pendingCatches(useAppStore.getState()).due.map((c) => c.id)).toEqual(["hcat"]);
	});

	it("never uploads a species seen again: the leaderboard counts each once", () => {
		const catchLog: CatchEvent[] = [
			{ id: "lady", at: 9_000 },
			{ id: "lady", at: 9_100, again: true },
		];
		setup({ catchLog, online: { since: 5_000 } });
		expect(pendingCatches(useAppStore.getState()).due.map((c) => c.at)).toEqual([9_000]);
	});

	it("holds earlier catches back until the user agrees", () => {
		setup({ catchLog: [...log(2, 1_000), ...log(1, 9_000)], online: { since: 5_000 } });
		const { due, older } = pendingCatches(useAppStore.getState());
		expect(due.map((c) => c.at)).toEqual([9_000]);
		expect(older).toHaveLength(2);
	});

	it("includes them once backfill is accepted, and skips what is already uploaded", () => {
		const l = log(3, 1_000);
		setup({ catchLog: l, online: { since: 5_000, backfill: true, uploaded: [catchKey(l[0]!)] } });
		const { due, older } = pendingCatches(useAppStore.getState());
		expect(due).toHaveLength(2);
		expect(older).toHaveLength(0);
	});

	it("uploads nothing before Network was ever on", () => {
		setup({ catchLog: log(2, 1_000) });
		expect(pendingCatches(useAppStore.getState()).due).toHaveLength(0);
	});
});

describe("syncCatches", () => {
	it("uploads in batches, reports progress and marks catches uploaded", async () => {
		setup({ catchLog: log(120, 10_000), online: { since: 1 } });
		const spy = vi.spyOn(backend, "publishCatches").mockResolvedValue();
		await syncCatches();
		expect(spy.mock.calls.map((c) => c[0].length)).toEqual([50, 50, 20]);
		const s = useAppStore.getState();
		expect(s.online.uploaded).toHaveLength(120);
		expect(s.online.hasData).toBe(true);
		expect(s.syncStatus.phase).toBe("idle");
	});

	it("sends a catch once, however often an imported log lists it", async () => {
		const [c] = log(1, 10_000) as [CatchEvent];
		setup({ catchLog: Array.from({ length: 120 }, () => c), online: { since: 1 } });
		const spy = vi.spyOn(backend, "publishCatches").mockResolvedValue();
		await syncCatches();
		expect(spy.mock.calls.map((call) => call[0].length)).toEqual([1]);
	});

	it("keeps failed catches pending and shows the error", async () => {
		setup({ catchLog: log(3, 10_000), online: { since: 1 } });
		vi.spyOn(backend, "publishCatches").mockRejectedValue(new Error("offline"));
		await syncCatches();
		const s = useAppStore.getState();
		expect(s.online.uploaded).toHaveLength(0);
		expect(s.syncStatus).toMatchObject({ phase: "error", done: 0, total: 3 });
		expect(pendingCatches(s).due).toHaveLength(3);
	});

	it("sends exact coordinates only when location sharing is on", async () => {
		setup({ catchLog: log(1, 10_000), online: { since: 1 }, share: false });
		const spy = vi.spyOn(backend, "publishCatches").mockResolvedValue();
		await syncCatches();
		expect(spy.mock.calls[0]![0][0]).toEqual({ bugId: "bug0", at: 10_000 });

		setup({ catchLog: log(1, 20_000), online: { since: 1 }, share: true });
		await syncCatches();
		const sent = spy.mock.calls[1]![0][0]!;
		expect(sent).toMatchObject({ lat: 50 });
	});

	it("never sends the place of a library photo: its date isn't the one the server would show", async () => {
		const catchLog = log(1, 30_000).map((c) => ({ ...c, takenAt: 5 }));
		setup({ catchLog, online: { since: 1 }, share: true });
		const spy = vi.spyOn(backend, "publishCatches").mockResolvedValue();
		await syncCatches();
		expect(spy.mock.lastCall![0]).toEqual([{ bugId: "bug0", at: 30_000 }]);
	});

	it("does nothing while Network is off", async () => {
		setup({ catchLog: log(2, 10_000), online: { since: 1 }, networkOn: false });
		const spy = vi.spyOn(backend, "publishCatches").mockResolvedValue();
		await syncCatches();
		expect(spy).not.toHaveBeenCalled();
	});
});

describe("removing locations while an upload is on its way", () => {
	/** What reached the server, in order. An upload arrives only when the test lets it. */
	function server() {
		const got: string[] = [];
		const arrive: (() => void)[] = [];
		const upload = (label: string) =>
			new Promise<void>((resolve) => {
				arrive.push(() => {
					got.push(label);
					resolve();
				});
			});
		const located = (c: { lat?: number }) => (c.lat === undefined ? "plain" : "located");
		vi.spyOn(backend, "publishCatches").mockImplementation((cs) => upload(cs.map(located).join()));
		vi.spyOn(backend, "publishCatch").mockImplementation((c) => upload(located(c)));
		vi.spyOn(backend, "clearLocation").mockImplementation(async () => void got.push("clear pin"));
		vi.spyOn(backend, "clearLocations").mockImplementation(async () => void got.push("clear all"));
		vi.spyOn(backend, "deleteAccount").mockImplementation(async () => void got.push("delete"));
		return { got, arrive };
	}
	const [first] = log(1, 10_000) as [CatchEvent];

	it.each([
		["the batch upload", () => syncCatches()],
		["the first publish", () => publishCatch({ bugId: first.id, at: first.at, lat: 50, lng: 19 })],
	])("clears a removed pin after %s that still carries it", async (_name, start) => {
		setup({ catchLog: [first], online: { since: 1 }, share: true });
		const { got, arrive } = server();
		const uploaded = start();
		useAppStore.getState().removeMapPin(first.at);
		const cleared = clearOnlinePin(first);
		await Promise.resolve();
		arrive[0]!();
		await Promise.all([uploaded, cleared]);
		expect(got).toEqual(["located", "clear pin"]);
		expect(useAppStore.getState().online.pinsOwed).toEqual([]);
	});

	it("clears all locations last, and batches still to come leave them out", async () => {
		setup({ catchLog: log(60, 10_000), online: { since: 1, hasData: true }, share: true });
		const { got, arrive } = server();
		const uploaded = syncCatches();
		const cleared = clearOnlineLocations(); // sharing itself is switched off a moment later
		arrive[0]!();
		await vi.waitFor(() => expect(arrive).toHaveLength(2));
		arrive[1]!();
		await Promise.all([uploaded, cleared]);
		expect(got.filter((x) => x.startsWith("located"))).toHaveLength(1);
		expect(got.indexOf("clear all")).toBeGreaterThan(got.findIndex((x) => x.startsWith("located")));
		expect(got.some((x) => x.startsWith("plain"))).toBe(true);
	});

	it("deletes the account after the upload under way, and sends nothing more", async () => {
		setup({ catchLog: log(60, 10_000), online: { since: 1, hasData: true }, share: true });
		const { got, arrive } = server();
		const uploaded = syncCatches();
		const deleted = deleteOnlineData();
		await Promise.resolve();
		arrive[0]!();
		expect(await deleted).toBe(true);
		await uploaded;
		expect(got).toHaveLength(2);
		expect(got[1]).toBe("delete");
		expect(arrive).toHaveLength(1);
		expect(useAppStore.getState().online).toEqual(EMPTY_ONLINE);
	});

	it("a later batch doesn't bring back a pin removed meanwhile", async () => {
		const catches = log(51, 10_000);
		setup({ catchLog: catches, online: { since: 1, hasData: true }, share: true });
		const { got, arrive } = server();
		const uploaded = syncCatches();
		useAppStore.getState().removeMapPin(catches[50]!.at);
		const cleared = clearOnlinePin(catches[50]!);
		arrive[0]!();
		await vi.waitFor(() => expect(arrive).toHaveLength(2));
		arrive[1]!();
		await Promise.all([uploaded, cleared]);
		expect(got.filter((x) => !x.startsWith("clear"))[1]).toBe("plain");
	});
});

describe("deleteOnlineData", () => {
	it("turns training sharing off and empties the queue, so nothing earlier goes up later", async () => {
		setup({ catchLog: log(1, 1), online: { since: 1, hasData: true } });
		useAppStore.getState().setProfile({ trainingShareOn: true });
		const q = await import("@/backend/trainingQueue");
		const clear = vi.spyOn(q, "clearQueue").mockResolvedValue();
		vi.spyOn(backend, "deleteAccount").mockResolvedValue();
		expect(await deleteOnlineData()).toBe(true);
		expect(useAppStore.getState().profile.trainingShareOn).toBe(false);
		expect(clear).toHaveBeenCalled();
	});

	it("resets the bookkeeping after the server deleted everything", async () => {
		setup({ catchLog: log(1, 1), online: { since: 1, hasData: true, uploaded: ["x:1"] } });
		vi.spyOn(backend, "deleteAccount").mockResolvedValue();
		expect(await deleteOnlineData()).toBe(true);
		expect(useAppStore.getState().online).toEqual(EMPTY_ONLINE);
	});

	it("moves to a fresh identity: the deleted id is public and anyone could claim it", async () => {
		setup({ catchLog: log(1, 1), online: { since: 1, hasData: true } });
		const before = useAppStore.getState();
		vi.spyOn(backend, "deleteAccount").mockResolvedValue();
		await deleteOnlineData();
		const after = useAppStore.getState();
		expect(after.backendUserId).not.toBe(before.backendUserId);
		expect(after.backendSecret).not.toBe(before.backendSecret);
		expect(after.backendSecret).toMatch(/^[0-9a-f]{64}$/);
	});

	it("changes nothing if the server could not be reached", async () => {
		setup({ catchLog: log(1, 1), online: { since: 1, hasData: true, uploaded: ["x:1"] } });
		const { backendUserId } = useAppStore.getState();
		vi.spyOn(backend, "deleteAccount").mockRejectedValue(new Error("offline"));
		expect(await deleteOnlineData()).toBe(false);
		expect(useAppStore.getState().online.hasData).toBe(true);
		expect(useAppStore.getState().backendUserId).toBe(backendUserId);
	});
});

describe("owed privacy cleanups", () => {
	it("remembers a hide that failed and retries it at launch, even with Network now off", async () => {
		setup({ catchLog: [], online: { hasData: true }, networkOn: false });
		const hide = vi.spyOn(backend, "syncProfile").mockRejectedValueOnce(new Error("offline"));
		expect(await hideOnlineProfile()).toBe(false);
		expect(useAppStore.getState().online.hideOwed).toBe(true);

		hide.mockResolvedValueOnce();
		await settleOwedCleanups();
		expect(hide).toHaveBeenLastCalledWith(expect.objectContaining({ leaderboardVisible: false }));
		expect(useAppStore.getState().online.hideOwed).toBe(false);
	});

	it("remembers a location clear that failed and retries it at launch", async () => {
		setup({ catchLog: [], online: { hasData: true } });
		const clear = vi.spyOn(backend, "clearLocations").mockRejectedValueOnce(new Error("offline"));
		expect(await clearOnlineLocations()).toBe(false);
		expect(useAppStore.getState().online.clearLocationsOwed).toBe(true);

		clear.mockResolvedValueOnce();
		await settleOwedCleanups();
		expect(clear).toHaveBeenCalledTimes(2);
		expect(useAppStore.getState().online.clearLocationsOwed).toBe(false);
	});

	it("called at launch before the saved state is loaded, waits for it and then settles", async () => {
		useAppStore.setState({ hydrated: false, online: EMPTY_ONLINE });
		const clear = vi.spyOn(backend, "clearLocations").mockResolvedValue();
		const settled = settleOwedCleanups();
		setup({ catchLog: [], online: { hasData: true, clearLocationsOwed: true } });
		useAppStore.setState({ hydrated: true });
		await settled;
		expect(clear).toHaveBeenCalledOnce();
		expect(useAppStore.getState().online.clearLocationsOwed).toBe(false);
	});

	it("removes one pin online too, and retries it at launch if that failed", async () => {
		setup({ catchLog: [], online: { hasData: true }, networkOn: false });
		const clear = vi.spyOn(backend, "clearLocation").mockRejectedValueOnce(new Error("offline"));
		await clearOnlinePin({ id: "lady", at: 7 });
		expect(useAppStore.getState().online.pinsOwed).toEqual(["lady:7"]);

		clear.mockResolvedValueOnce();
		await settleOwedCleanups();
		expect(clear).toHaveBeenLastCalledWith("lady", 7);
		expect(useAppStore.getState().online.pinsOwed).toEqual([]);
	});

	it("asks the server nothing about a pin while nothing is online", async () => {
		setup({ catchLog: [], online: { hasData: false } });
		const clear = vi.spyOn(backend, "clearLocation").mockResolvedValue();
		await clearOnlinePin({ id: "lady", at: 7 });
		expect(clear).not.toHaveBeenCalled();
	});

	it("drops an owed hide once Network is back on: the profile sync sends the real settings", async () => {
		setup({ catchLog: [], online: { hasData: true, hideOwed: true }, networkOn: true });
		const hide = vi.spyOn(backend, "syncProfile").mockResolvedValue();
		await settleOwedCleanups();
		expect(hide).not.toHaveBeenCalled();
	});

	it("forgets what was owed once the account is deleted", async () => {
		setup({ catchLog: [], online: { hasData: true, hideOwed: true, clearLocationsOwed: true } });
		vi.spyOn(backend, "deleteAccount").mockResolvedValue();
		await deleteOnlineData();
		expect(useAppStore.getState().online).toEqual(EMPTY_ONLINE);
	});
});
