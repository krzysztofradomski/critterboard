import { createElement, useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Which screens are mounted, in order, and which of them the player can see. */
const { mounted, shown, pressBack, dismissKeyboard } = vi.hoisted(() => ({
	mounted: [] as string[],
	shown: new Map<string, boolean>(),
	pressBack: { current: (): boolean => false },
	dismissKeyboard: vi.fn(),
}));

vi.mock("react-native", () => ({
	BackHandler: {
		addEventListener: (_event: string, listener: () => boolean) => {
			pressBack.current = listener;
			return { remove: () => undefined };
		},
	},
	Keyboard: { dismiss: dismissKeyboard },
	StyleSheet: { create: (s: unknown) => s, absoluteFill: {} },
	View: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/components/Screen", () => ({
	Screen: ({ keyName, children }: { keyName: string; children: { type: { screen: string } } }) => {
		shown.set(children.type.screen, keyName !== "hidden");
		return children;
	},
}));

function useMounted(name: string) {
	useEffect(() => {
		mounted.push(name);
		return () => void mounted.splice(mounted.indexOf(name), 1);
	}, [name]);
	return null;
}
function screen(name: string) {
	return Object.assign(() => useMounted(name), { screen: name });
}
vi.mock("@/screens/Activity", () => ({ Activity: screen("activity") }));
vi.mock("@/screens/Chat", () => ({ Chat: screen("chat") }));
vi.mock("@/screens/Dex", () => ({ Dex: screen("dex") }));
vi.mock("@/screens/Disambiguate", () => ({ Disambiguate: screen("disambiguate") }));
vi.mock("@/screens/Help", () => ({ Help: screen("help") }));
vi.mock("@/screens/Home", () => ({ Home: screen("home") }));
vi.mock("@/screens/ImportPhotos", () => ({ ImportPhotos: screen("importPhotos") }));
vi.mock("@/screens/LoadFailed", () => ({ LoadFailed: screen("loadFailed") }));
vi.mock("@/screens/Map", () => ({ MapScreen: screen("map") }));
vi.mock("@/screens/MeHub", () => ({ MeHub: screen("me") }));
vi.mock("@/screens/NoMatch", () => ({ NoMatch: screen("nomatch") }));
vi.mock("@/screens/Onboarding", () => ({ Onboarding: screen("onboarding") }));
vi.mock("@/screens/OpenSourceLibraries", () => ({ OpenSourceLibraries: screen("openSourceLibraries") }));
vi.mock("@/screens/Permissions", () => ({ Permissions: screen("permissions") }));
vi.mock("@/screens/RegionDetail", () => ({ RegionDetail: screen("region") }));
vi.mock("@/screens/Result", () => ({ Result: screen("result") }));
vi.mock("@/screens/Scan", () => ({ Scan: screen("scan") }));
vi.mock("@/screens/Settings", () => ({ Settings: screen("settings") }));
vi.mock("@/screens/Streak", () => ({ Streak: screen("streak") }));

import { Router } from "@/navigation/Router";
import { useAppStore } from "@/store/useAppStore";
import { change, mount } from "../../mount";

const FRESH = useAppStore.getInitialState();
const go = (...args: Parameters<typeof FRESH.go>) => change(() => useAppStore.getState().go(...args));

let unmount = async () => {};
beforeEach(async () => {
	await unmount();
	shown.clear();
	useAppStore.setState({ ...FRESH, hydrated: true, loadFailed: false, stack: [{ name: "home", params: undefined }] });
	({ unmount } = await mount(createElement(Router)));
});

describe("what the player sees at launch", () => {
	it("is nothing until the saved state is read, then home", async () => {
		await change(() => useAppStore.setState({ hydrated: false }));
		expect(mounted).toEqual([]);
		await change(() => useAppStore.setState({ hydrated: true }));
		expect(mounted).toEqual(["home"]);
	});

	it("is the way out when the saved state can't be read", async () => {
		await change(() => useAppStore.setState({ hydrated: false, loadFailed: true }));
		expect(mounted).toEqual(["loadFailed"]);
	});
});

describe("moving between screens", () => {
	it("keeps the main tabs mounted but hidden, and the camera only while it is open", async () => {
		await go("scan");
		expect(mounted).toEqual(["home", "scan"]);
		expect(shown.get("home")).toBe(false);
		await go("dex");
		expect(mounted).toEqual(["home", "dex"]);
		await go("home");
		expect(mounted).toEqual(["home", "dex"]);
		expect(shown.get("home")).toBe(true);
		expect(shown.get("dex")).toBe(false);
	});

	it("starts over with onboarding: nothing of the old session stays mounted", async () => {
		await go("dex");
		await change(() => useAppStore.setState({ stack: [{ name: "onboarding", params: undefined }] }));
		expect(mounted).toEqual(["onboarding"]);
	});

	it("puts the keyboard away on every change of screen", async () => {
		dismissKeyboard.mockClear();
		await go("dex");
		expect(dismissKeyboard).toHaveBeenCalledOnce();
	});

	it("Android's back button goes one screen back, and leaves the app from the first one", async () => {
		await go("settings");
		await change(() => expect(pressBack.current()).toBe(true));
		expect(useAppStore.getState().stack).toHaveLength(1);
		expect(pressBack.current()).toBe(false);
	});
});
