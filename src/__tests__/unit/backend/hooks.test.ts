import { beforeEach, describe, expect, it, vi } from "vitest";

const { onAppState } = vi.hoisted(() => ({ onAppState: { current: (_state: string) => {} } }));
vi.mock("react-native", () => ({
	AppState: {
		addEventListener: (_event: string, listener: (state: string) => void) => {
			onAppState.current = listener;
			return { remove: () => undefined };
		},
	},
}));

import { BackendError, backend, type LeaderboardPage, type Sighting } from "@/backend";
import {
	useFeed,
	useFriends,
	useLeaderboard,
	useNearbySightings,
	usePublishCatch,
	useSyncProfile,
	useToggleFollow,
	useTrainingMarks,
	useTrainingStats,
	useTrainingUploader,
} from "@/backend/hooks";
import * as sync from "@/backend/sync";
import * as queue from "@/backend/trainingQueue";
import type { ContributionMeta } from "@/lib/contributions";
import { useAppStore } from "@/store/useAppStore";
import { change, mountHook } from "../../mount";

const FRESH = useAppStore.getInitialState();
const profile = (over: Partial<typeof FRESH.profile>) =>
	useAppStore.setState((s) => ({ profile: { ...s.profile, ...over } }));

let unmount = async () => {};
async function use<T>(hook: () => T): Promise<{ readonly now: T }> {
	const mounted = await mountHook(hook, undefined);
	unmount = mounted.unmount;
	return mounted;
}

beforeEach(async () => {
	await unmount();
	unmount = async () => {};
	vi.restoreAllMocks();
	useAppStore.setState({ ...FRESH, profile: { ...FRESH.profile, networkOn: true } });
});

const board = (totalCount: number) =>
	({ scope: "weekly", entries: [], selfRank: null, totalCount, fetchedAt: 0, nextCursor: null }) as LeaderboardPage;

describe("a page a screen shows", () => {
	it("is never asked for while Network is off, and is once it goes on", async () => {
		profile({ networkOn: false });
		const fetch = vi.spyOn(backend, "fetchLeaderboard").mockResolvedValue(board(3));
		const page = await use(() => useLeaderboard("weekly", { limit: 10 }));
		expect(fetch).not.toHaveBeenCalled();
		expect(page.now).toMatchObject({ data: null, loading: false, error: { kind: "offline" } });

		await change(() => profile({ networkOn: true }));
		expect(fetch).toHaveBeenCalledExactlyOnceWith("weekly", { cursor: undefined, limit: 10 });
		expect(page.now).toMatchObject({ data: { totalCount: 3 }, loading: false, error: null });
	});

	it("is the newest one, also when an older request answers last", async () => {
		const answers: ((page: LeaderboardPage) => void)[] = [];
		vi.spyOn(backend, "fetchLeaderboard").mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
		const page = await use(() => useLeaderboard("weekly"));
		await change(() => page.now.refetch());
		await change(() => answers[1]!(board(2)));
		await change(() => answers[0]!(board(1)));
		expect(page.now.data?.totalCount).toBe(2);
	});

	it.each([
		["the server's own reason", new BackendError("rate-limited", "slow down"), "rate-limited"],
		["anything else", new TypeError("bad json"), "unknown"],
	])("says why it is missing: %s", async (_label, error, kind) => {
		vi.spyOn(backend, "fetchFeed").mockRejectedValue(error);
		const page = await use(() => useFeed());
		expect(page.now).toMatchObject({ data: null, loading: false, error: { kind } });
	});
});

describe("following someone", () => {
	it("shows at once, tells the server, and reloads the list of friends", async () => {
		const fetch = vi.spyOn(backend, "fetchFriends");
		const follow = vi.spyOn(backend, "follow").mockRejectedValue(new Error("offline"));
		const unfollow = vi.spyOn(backend, "unfollow").mockResolvedValue();
		const friends = await use(() => ({ list: useFriends("following"), toggle: useToggleFollow() }));
		await change(() => friends.now.toggle("ann"));
		expect(useAppStore.getState().followed).toContain("ann");
		expect(follow).toHaveBeenCalledExactlyOnceWith("ann");
		expect(fetch).toHaveBeenCalledTimes(2);
		await change(() => friends.now.toggle("ann"));
		expect(useAppStore.getState().followed).not.toContain("ann");
		expect(unfollow).toHaveBeenCalledExactlyOnceWith("ann");
	});

	it("stays on the phone while Network is off", async () => {
		profile({ networkOn: false });
		const follow = vi.spyOn(backend, "follow");
		const toggle = await use(() => useToggleFollow());
		await change(() => toggle.now("ann"));
		expect(useAppStore.getState().followed).toContain("ann");
		expect(follow).not.toHaveBeenCalled();
	});
});

describe("the player's profile on the server", () => {
	const place = { lat: 50, lng: 19, region: "Poland" } as typeof FRESH.mapLocation;

	it("follows what they change, and names their region only if they share it", async () => {
		useAppStore.setState({ mapLocation: place });
		const send = vi.spyOn(backend, "syncProfile").mockResolvedValue();
		await use(() => useSyncProfile());
		expect(send).toHaveBeenLastCalledWith({ displayName: "you", leaderboardVisible: true, country: "private" });
		await change(() => profile({ name: "Ann", leaderboardOn: false, locationShareOn: true }));
		expect(send).toHaveBeenLastCalledWith({ displayName: "Ann", leaderboardVisible: false, country: "Poland" });
	});

	it("is not sent while Network is off", async () => {
		profile({ networkOn: false });
		const send = vi.spyOn(backend, "syncProfile");
		await use(() => useSyncProfile());
		expect(send).not.toHaveBeenCalled();
		expect(useAppStore.getState().online.since).toBeNull();
	});

	it("once accepted, there is data online, and no hiding left to do", async () => {
		useAppStore.setState((s) => ({ online: { ...s.online, hideOwed: true } }));
		vi.spyOn(backend, "syncProfile").mockResolvedValue();
		await use(() => useSyncProfile());
		expect(useAppStore.getState().online).toMatchObject({ hasData: true, hideOwed: false });
		expect(useAppStore.getState().online.since).not.toBeNull();
	});

	it("that the server didn't get leaves an owed hide owed", async () => {
		useAppStore.setState((s) => ({ online: { ...s.online, hideOwed: true } }));
		vi.spyOn(backend, "syncProfile").mockRejectedValue(new Error("offline"));
		await use(() => useSyncProfile());
		expect(useAppStore.getState().online).toMatchObject({ hasData: false, hideOwed: true });
	});
});

describe("publishing a catch", () => {
	beforeEach(() =>
		useAppStore.setState({
			catchLog: [
				{ id: "lady", at: 10 },
				{ id: "hcat", at: 11, source: "manual" },
				{ id: "lady", at: 12, again: true },
			],
		}),
	);

	it("sends its place only when there is one", async () => {
		const send = vi.spyOn(sync, "publishCatch").mockResolvedValue();
		const publish = await use(() => usePublishCatch());
		publish.now("lady", 10, 50, 19);
		publish.now("lady", 10);
		expect(send.mock.calls).toEqual([[{ bugId: "lady", at: 10, lat: 50, lng: 19 }], [{ bugId: "lady", at: 10 }]]);
	});

	it("never sends a species the player named, one seen again, or anything with Network off", async () => {
		const send = vi.spyOn(sync, "publishCatch");
		const publish = await use(() => usePublishCatch());
		publish.now("hcat", 11);
		publish.now("lady", 12);
		profile({ networkOn: false });
		publish.now("lady", 10);
		expect(send).not.toHaveBeenCalled();
	});

	it("that fails goes up with the next batch", async () => {
		vi.spyOn(sync, "publishCatch").mockRejectedValue(new Error("offline"));
		const batch = vi.spyOn(sync, "syncCatches").mockResolvedValue();
		const publish = await use(() => usePublishCatch());
		publish.now("lady", 10);
		await vi.waitFor(() => expect(batch).toHaveBeenCalledOnce());
	});
});

describe("other players' sightings", () => {
	const seen = (bugId: string): Sighting => ({ bugId, lat: 50, lng: 19, at: 5 });
	const at = (lat: number) => useAppStore.setState({ mapLocation: { lat, lng: 19 } as typeof FRESH.mapLocation });

	it("are asked for only when the player wants them, and list only species this phone knows", async () => {
		at(50);
		const fetch = vi.spyOn(backend, "fetchNearbySightings").mockResolvedValue([seen("lady"), seen("not-in-my-pack")]);
		const nearby = await use(() => useNearbySightings());
		expect(nearby.now).toEqual([]);
		expect(fetch).not.toHaveBeenCalled();
		await change(() => profile({ sightingsOn: true }));
		expect(nearby.now).toEqual([seen("lady")]);
		await change(() => profile({ sightingsOn: false }));
		expect(nearby.now).toEqual([]);
	});

	it("are kept for ten minutes for the same spot, and asked for again somewhere else", async () => {
		profile({ sightingsOn: true });
		at(51);
		const fetch = vi.spyOn(backend, "fetchNearbySightings").mockResolvedValue([seen("lady")]);
		await use(() => useNearbySightings());
		await unmount();
		const nearby = await use(() => useNearbySightings());
		expect(nearby.now).toEqual([seen("lady")]);
		await change(() => at(51.001)); // a GPS wobble
		expect(fetch).toHaveBeenCalledOnce();
		await change(() => at(52));
		expect(fetch).toHaveBeenCalledTimes(2);
	});
});

describe("photos shared for training", () => {
	const meta = (id: string, bug_id: string) => ({ id, bug_id }) as ContributionMeta; // the queue reads only these

	it("go up only while Network and the switch are on, and again when the app comes back", async () => {
		const run = vi.spyOn(queue, "processQueue").mockResolvedValue({ sent: 0 });
		await use(() => useTrainingUploader());
		expect(run).not.toHaveBeenCalled();
		await change(() => profile({ trainingShareOn: true }));
		expect(run).toHaveBeenCalledOnce();
		onAppState.current("background");
		expect(run).toHaveBeenCalledOnce();
		onAppState.current("active");
		expect(run).toHaveBeenCalledTimes(2);

		const { shouldContinue } = run.mock.lastCall![0];
		expect(shouldContinue()).toBe(true);
		profile({ trainingShareOn: false });
		expect(shouldContinue()).toBe(false);
	});

	it("are marked waiting, then shared; deleting them clears both, on the phone and the server", async () => {
		vi.spyOn(backend, "fetchContributionCount").mockResolvedValue(4);
		const remove = vi.spyOn(backend, "deleteContributions").mockResolvedValue();
		const training = await use(() => ({ mark: useTrainingMarks(), stats: useTrainingStats() }));
		await change(() => queue.enqueueContribution(meta("c_1", "lady"), "file:///p.jpg"));
		expect(training.now.mark("lady")).toBe("waiting");
		expect(training.now.mark("hcat")).toBeNull();
		expect(training.now.stats).toMatchObject({ waiting: 1, shared: 4 });

		await change(() =>
			queue.processQueue({
				upload: async () => 201,
				fileExists: async () => true,
				deleteFile: async () => undefined,
				now: Date.now,
				shouldContinue: () => true,
			}),
		);
		expect(training.now.mark("lady")).toBe("shared");
		expect(training.now.stats.waiting).toBe(0);

		await change(async () => expect(await training.now.stats.deleteAll()).toBe(true));
		expect(remove).toHaveBeenCalledOnce();
		expect(training.now.mark("lady")).toBeNull();
		expect(training.now.stats.shared).toBe(0);
	});

	it("are not said to be deleted when the server wasn't told", async () => {
		vi.spyOn(backend, "fetchContributionCount").mockRejectedValue(new Error("offline"));
		vi.spyOn(backend, "deleteContributions").mockRejectedValue(new Error("offline"));
		const stats = await use(() => useTrainingStats());
		await change(async () => expect(await stats.now.deleteAll()).toBe(false));
		await change(() => profile({ networkOn: false }));
		await change(async () => expect(await stats.now.deleteAll()).toBe(false));
		expect(stats.now.shared).toBeNull();
	});
});
