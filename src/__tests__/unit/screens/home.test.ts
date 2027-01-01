import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const near = vi.hoisted(() => ({ now: null as Bug[] | null }));
vi.mock("react-native", async () => (await import("../../screen")).reactNative);
vi.mock("@/lib/nearby", () => ({ useSpeciesNear: () => near.now }));
vi.mock("@/components/CameraScene", () => ({ CameraScene: () => null })); // drawn with react-native-svg
vi.mock("@/ai/appleChat", () => ({ chatOffered: () => false }));
vi.mock("@/lib/useChatAvailability", () => ({ useChatAvailability: () => undefined }));

import { BUGS, type Bug } from "@/data/bugs";
import { t } from "@/i18n";
import { Home } from "@/screens/Home";
import { useAppStore } from "@/store/useAppStore";
import { mount } from "../../mount";
import { button, press, shows } from "../../screen";

const FRESH = useAppStore.getInitialState();
const say = (key: string, vars?: Record<string, string | number>) => t("en", key, vars);
const top = () => {
	const { stack } = useAppStore.getState();
	return stack[stack.length - 1]!;
};
const many = BUGS.slice(0, 12);

let screen: Awaited<ReturnType<typeof mount>>;
async function open(state: Partial<typeof FRESH> = {}) {
	useAppStore.setState({ ...FRESH, activeRegion: "eu", ...state });
	useAppStore.getState().go("home");
	screen = await mount(createElement(Home));
}
beforeEach(() => {
	near.now = null;
});
afterEach(() => screen.unmount());

describe("near you this month, on Home", () => {
	it("says how much of it is caught, and opens the list", async () => {
		near.now = [...many];
		await open({ dex: new Set([many[0]!.id, many[1]!.id]) });
		expect(shows(say("home.nearCount", { caught: 2, total: 12 }))).toBe(true);
		await press(say("home.near"));
		expect(top()).toMatchObject({ name: "dex", params: { near: true } });
	});

	it("isn't there when it isn't known, or when little is out", async () => {
		await open();
		expect(button(say("home.near"))).toBeUndefined();
		await screen.unmount();
		near.now = many.slice(0, 2);
		await open();
		expect(button(say("home.near"))).toBeUndefined();
	});
});

describe("adding photos from before, on Home", () => {
	it("is offered to a player with a small Dex, or when little is out, and opens the gallery", async () => {
		await open();
		await press(say("home.photosCta"));
		expect(top()).toMatchObject({ name: "scan", params: { gallery: true } });
		await screen.unmount();

		const dex = new Set(many.map((b) => b.id));
		near.now = [...many];
		await open({ dex });
		expect(button(say("home.photosCta"))).toBeUndefined();
		await screen.unmount();
		near.now = [];
		await open({ dex });
		expect(button(say("home.photosCta"))).toBeDefined();
	});

	it("waits for a species pack, which names them", async () => {
		await open({ activeRegion: null });
		expect(button(say("home.photosCta"))).toBeUndefined();
	});
});
