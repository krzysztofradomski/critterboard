import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const near = vi.hoisted(() => ({ now: null as Bug[] | null }));
vi.mock("react-native", async () => (await import("../../screen")).reactNative);
vi.mock("@/lib/nearby", () => ({ useSpeciesNear: () => near.now }));

import { type Bug, findBug } from "@/data/bugs";
import { t } from "@/i18n";
import { bugName } from "@/i18n/helpers";
import type { RouteParamMap } from "@/navigation/routes";
import { Dex } from "@/screens/Dex";
import { useAppStore } from "@/store/useAppStore";
import { change, mount } from "../../mount";
import { button, parts, press, shows } from "../../screen";

const FRESH = useAppStore.getInitialState();
const say = (key: string, vars?: Record<string, string | number>) => t("en", key, vars);
const name = (id: string) => bugName("en", id);
const bugs = (...ids: string[]) => ids.map((id) => findBug(id)!);
const top = () => {
	const { stack } = useAppStore.getState();
	return stack[stack.length - 1]!;
};

let screen: Awaited<ReturnType<typeof mount>>;
async function open(params?: RouteParamMap["dex"]) {
	useAppStore.getState().go("dex", params);
	screen = await mount(createElement(Dex));
}

beforeEach(() => {
	near.now = null;
	useAppStore.setState({ ...FRESH, dex: new Set(["lady"]), catchLog: [{ id: "lady", at: 5 }] });
});
afterEach(() => screen.unmount());

describe("the Dex", () => {
	it("names what is caught, and keeps the rest a secret that can't be opened", async () => {
		await open();
		expect(shows(name("lady"))).toBe(true);
		expect(shows(name("hcat"))).toBe(false);
		expect(button(say("dex.uncaughtName"))?.disabled).toBe(true);
		await press(name("lady"));
		expect(top()).toMatchObject({ name: "result", params: { id: "lady" } });
	});

	it("has no list for here while nobody knows what lives here", async () => {
		await open();
		expect(button(say("dex.filter.near"))).toBeUndefined();
	});
});

describe("near you now", () => {
	it("names what to look for, the likeliest first, before what is caught; each can be opened", async () => {
		near.now = bugs("hcat", "lady", "harl");
		await open({ near: true });
		const cells = [name("hcat"), name("harl"), name("lady")];
		expect(cells.every(shows)).toBe(true);
		expect(shows(name("stag"))).toBe(false);
		const shown = parts("Text").map((p) => p.children);
		expect(shown.filter((x) => cells.includes(x as string))).toEqual(cells);
		await press(name("hcat"));
		expect(top()).toMatchObject({ name: "result", params: { id: "hcat" } });
	});

	it("is a filter of the whole Dex, and can be searched by name", async () => {
		near.now = bugs("hcat", "harl");
		await open();
		expect(shows(name("hcat"))).toBe(false);
		await press(say("dex.filter.near"));
		expect(shows(name("hcat"))).toBe(true);
		const search = parts("TextInput")[0] as { onChangeText: (text: string) => void };
		await change(() => search.onChangeText(name("harl")));
		expect(shows(name("hcat"))).toBe(false);
		expect(shows(name("harl"))).toBe(true);
	});

	it("says so when little is out, as in winter", async () => {
		near.now = [];
		await open({ near: true });
		expect(shows(say("dex.nearEmpty"))).toBe(true);
	});
});
