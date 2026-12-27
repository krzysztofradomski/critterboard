import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { onAppState } = vi.hoisted(() => ({ onAppState: { current: (_state: string) => {} } }));
vi.mock("react-native", () => ({
	AppState: {
		addEventListener: (_event: string, listener: (state: string) => void) => {
			onAppState.current = listener;
			return { remove: () => undefined };
		},
	},
	StyleSheet: { create: (s: unknown) => s },
	View: ({ children }: { children: unknown }) => children,
}));
vi.mock("react-native-safe-area-context", () => ({
	SafeAreaProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock("expo-status-bar", () => ({ StatusBar: () => null }));
vi.mock("@/navigation/Router", () => ({ Router: () => null }));
vi.mock("@/components/Toast", () => ({ Toast: () => null }));

// What a launch sets off. Each has its own tests; here it matters when they run, and with what.
vi.mock("@/ai/appleChat", () => ({ removeOldChatModels: vi.fn(async () => undefined) }));
vi.mock("@/backend/hooks", () => ({
	useBackendIdentityBridge: vi.fn(),
	useSyncProfile: vi.fn(),
	useTrainingUploader: vi.fn(),
}));
vi.mock("@/backend/sync", () => ({ settleOwedCleanups: vi.fn(), syncCatches: vi.fn() }));
vi.mock("@/data/regionPacks", () => ({
	getPackData: () => null,
	hydrateInstalledPacks: vi.fn(async () => undefined),
	syncInstalledPacks: vi.fn(async () => undefined),
}));
vi.mock("@/i18n", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/i18n")>()),
	hydrateCachedPacks: vi.fn(async () => undefined),
	syncRemotePacks: vi.fn(),
}));
vi.mock("@/lib/analytics", () => ({ setAnalyticsEnabled: vi.fn(), track: vi.fn() }));
vi.mock("@/lib/notify", () => ({ syncStreakNudge: vi.fn() }));
vi.mock("@/store/useAppStore", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/store/useAppStore")>()),
	flushPersistedState: vi.fn(async () => undefined),
	sweepUnusedPhotos: vi.fn(async () => undefined),
}));

import { settleOwedCleanups, syncCatches } from "@/backend/sync";
import { hydrateInstalledPacks, type RegionPack, syncInstalledPacks } from "@/data/regionPacks";
import { hydrateCachedPacks, syncRemotePacks } from "@/i18n";
import { setAnalyticsEnabled, track } from "@/lib/analytics";
import { syncStreakNudge } from "@/lib/notify";
import { flushPersistedState, sweepUnusedPhotos, useAppStore } from "@/store/useAppStore";
import App from "../../../App";
import { change, mount } from "../mount";

const FRESH = useAppStore.getInitialState();
const profile = (over: object) => ({ profile: { ...FRESH.profile, ...over } });
const phoneSpeaks = (tag: string) =>
	vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
		...new Intl.DateTimeFormat("en").resolvedOptions(),
		locale: tag,
	});

let unmount = async () => {};
async function launch() {
	({ unmount } = await mount(createElement(App)));
}

beforeEach(async () => {
	await unmount();
	vi.restoreAllMocks();
	vi.clearAllMocks();
	useAppStore.setState({ ...FRESH, hydrated: false });
});

describe("starting the app", () => {
	it("waits for the saved state before cleaning up photos or applying the statistics choice", async () => {
		await launch();
		expect(settleOwedCleanups).toHaveBeenCalledOnce();
		expect(hydrateCachedPacks).toHaveBeenCalledWith(["en", "pl", "de", "es"]);
		expect(syncRemotePacks).toHaveBeenCalledOnce();
		expect(sweepUnusedPhotos).not.toHaveBeenCalled();
		expect(setAnalyticsEnabled).not.toHaveBeenCalled();

		await change(() => useAppStore.setState({ hydrated: true }));
		expect(sweepUnusedPhotos).toHaveBeenCalledOnce();
		expect(setAnalyticsEnabled).toHaveBeenCalledExactlyOnceWith(false);
		expect(track).not.toHaveBeenCalled(); // statistics are off until the player says yes
	});

	it("uploads waiting catches only once Network is on", async () => {
		await launch();
		expect(syncCatches).not.toHaveBeenCalled();
		await change(() => useAppStore.setState(profile({ networkOn: true })));
		expect(syncCatches).toHaveBeenCalledOnce();
	});

	it("reads the installed packs, and keeps the newer version an update brings", async () => {
		useAppStore.setState({
			...profile({ networkOn: true }),
			installedRegions: ["eu"],
			installedPackVersions: { eu: 3 },
			activeRegion: "eu",
		});
		await launch();
		expect(hydrateInstalledPacks).toHaveBeenCalledWith(["eu"], null, true);
		const sync = vi.mocked(syncInstalledPacks).mock.lastCall![0];
		expect(sync).toMatchObject({ networkOn: true, installedIds: ["eu"], installedVersions: { eu: 3 } });

		const pack: RegionPack = {
			id: "eu",
			version: 4,
			modelUrl: "https://x/m.pte",
			modelVersion: 1,
			bugs: [],
			labelMap: { "Apis mellifera": 0 },
		};
		await change(() => sync.onUpdated({ id: "eu", pack }));
		expect(useAppStore.getState()).toMatchObject({
			installedPackVersions: { eu: 4 },
			activeLabelMap: { "Apis mellifera": 0 },
		});
	});

	it("speaks the phone's language on the first launch, when it knows it", async () => {
		phoneSpeaks("de-AT");
		await launch();
		expect(useAppStore.getState().language).toBe("de");
	});

	it.each([
		["a phone in a language the app doesn't have", "fr-FR", false],
		["a player who already chose one", "de-DE", true],
	])("keeps the language for %s", async (_label, tag, hasOnboarded) => {
		phoneSpeaks(tag);
		useAppStore.setState({ hasOnboarded, language: "en" });
		await launch();
		expect(useAppStore.getState().language).toBe("en");
	});
});

describe("while the app is open", () => {
	it("saves at once when it goes to the background", async () => {
		await launch();
		onAppState.current("active");
		expect(flushPersistedState).not.toHaveBeenCalled();
		onAppState.current("background");
		expect(flushPersistedState).toHaveBeenCalledOnce();
	});

	it("counts screens only while the player's statistics and Network switches are both on", async () => {
		useAppStore.setState({ hydrated: true, ...profile({ analyticsOn: true, networkOn: true }) });
		await launch();
		await change(() => useAppStore.getState().go("dex"));
		expect(vi.mocked(track).mock.lastCall).toEqual(["screen:dex"]);
		await change(() => useAppStore.setState(profile({ analyticsOn: true, networkOn: false })));
		vi.mocked(track).mockClear();
		await change(() => useAppStore.getState().go("home"));
		expect(track).not.toHaveBeenCalled();
	});

	it("plans the streak reminder again after a catch", async () => {
		await launch();
		vi.mocked(syncStreakNudge).mockClear();
		const catchLog = [{ id: "lady", at: 5 }];
		await change(() => useAppStore.setState({ catchLog }));
		expect(syncStreakNudge).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ catchLog }));
	});
});
