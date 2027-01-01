import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => (await import("../../screen")).reactNative);
vi.mock("react-native-svg", () => ({ default: () => null }));
vi.mock("@/ai/appleChat", () => ({ chatOffered: () => false }));
vi.mock("@/lib/useChatAvailability", () => ({ useChatAvailability: () => undefined }));
vi.mock("@/components/CameraScene", () => ({ CameraScene: () => null }));
const sheet = vi.hoisted(() => ({ props: {} as object }));
vi.mock("@/components/NameItSheet", () => ({
	NameItSheet: (props: object) => {
		sheet.props = props;
		return null;
	},
}));

import { t } from "@/i18n";
import type { WiderAnswer } from "@/lib/widerAnswer";
import { Disambiguate } from "@/screens/Disambiguate";
import { NoMatch } from "@/screens/NoMatch";
import { useAppStore } from "@/store/useAppStore";
import { mount } from "../../mount";
import { press, shows } from "../../screen";

const FRESH = useAppStore.getInitialState();
const top = () => {
	const { stack } = useAppStore.getState();
	return stack[stack.length - 1]!;
};
const FAMILY: WiderAnswer = { level: "family", latin: "Carabidae", family: "Carabidae", order: "Coleoptera" };
const SCAN = { photoUri: "file:///shot.jpg", top3: ["lady", "harl"], top3p: [0.4, 0.35] };
const CHOICE = { ...SCAN, candidates: ["lady", "harl"], confs: [40, 35] };

let unmount = async () => {};
async function open(name: "disambiguate" | "nomatch", params: object) {
	useAppStore.getState().go(name, params);
	({ unmount } = await mount(createElement(name === "nomatch" ? NoMatch : Disambiguate)));
}
beforeEach(() => useAppStore.setState(FRESH));
afterEach(() => unmount());

describe("a scan that isn't sure of the species", () => {
	it.each([
		["disambiguate", CHOICE],
		["nomatch", SCAN],
	] as const)("says on %s which wider group it is", async (screen, params) => {
		await open(screen, { ...params, wider: FAMILY });
		expect(shows("Probably a ground beetle")).toBe(true);
		expect(shows("family Carabidae")).toBe(true);
	});

	it.each([
		["disambiguate", CHOICE],
		["nomatch", SCAN],
	] as const)("says nothing extra on %s when no group is sure", async (screen, params) => {
		await open(screen, params);
		expect(shows("Probably")).toBe(false);
	});

	it.each([
		["en", "Probably a ground beetle"],
		["pl", "Prawdopodobnie chrząszcz z rodziny biegaczowatych"],
		["de", "Wahrscheinlich ein Laufkäfer"],
		["es", "Probablemente un escarabajo"],
	] as const)("says it in the player's language (%s)", async (language, line) => {
		useAppStore.setState({ language });
		await open("nomatch", { ...SCAN, wider: FAMILY });
		expect(shows(line)).toBe(true);
	});

	it("names a genus by its family, and an order by its own name", async () => {
		await open("nomatch", { ...SCAN, wider: { ...FAMILY, level: "genus", latin: "Carabus" } });
		expect(shows("Probably a ground beetle")).toBe(true);
		expect(shows("genus Carabus · family Carabidae")).toBe(true);
		await unmount();
		await open("nomatch", { ...SCAN, wider: { level: "order", latin: "Coleoptera", order: "Coleoptera" } });
		expect(shows("Probably a beetle")).toBe(true);
		expect(shows("order Coleoptera")).toBe(true);
	});

	it("falls back to the order's name for a family that only an older pack knows", async () => {
		const wider = { level: "genus", latin: "Polistes", family: "Eumenidae", order: "Hymenoptera" } as const;
		await open("nomatch", { ...SCAN, wider });
		expect(shows("Probably a bee, wasp, ant or sawfly")).toBe(true);
	});

	it("doesn't call a 79% guess low, or count choices that aren't there", async () => {
		await open("disambiguate", { ...CHOICE, candidates: ["lady"], confs: [79] });
		expect(shows("BEST GUESS · 79%")).toBe(true);
		expect(shows("Three options")).toBe(false);
	});

	it("has the companion joke about finding nothing only when nothing was found", async () => {
		const joke = t("en", "personas.larva.noMatch");
		await open("nomatch", SCAN);
		expect(shows(joke)).toBe(true);
		await unmount();
		await open("nomatch", { ...SCAN, wider: FAMILY });
		expect(shows(joke)).toBe(false);
	});

	it.each([
		["en", "species"],
		["pl", "gatunku"],
		["de", "Art"],
		["es", "especie"],
	] as const)("says only that the species isn't known, without a made-up threshold (%s)", async (language, species) => {
		useAppStore.setState({ language });
		await open("nomatch", { ...SCAN, wider: FAMILY });
		expect(t(language, "noMatch.heroTitle")).toContain(species);
		expect(shows("%")).toBe(false);
	});

	it("only shows it: nothing is caught, and it isn't in what a player may share", async () => {
		const before = useAppStore.getState();
		await open("disambiguate", { ...CHOICE, wider: FAMILY });
		expect(sheet.props).not.toHaveProperty("wider");
		const { dex, catchLog, profile } = useAppStore.getState();
		expect([dex, catchLog, profile]).toEqual([before.dex, before.catchLog, before.profile]);
	});

	it("keeps when and where a library photo was taken, whichever way it goes on", async () => {
		const taken = { at: 5, place: { lat: 40, lng: -3 } };
		await open("disambiguate", { ...CHOICE, taken });
		expect(sheet.props).toMatchObject({ taken });
		await press("40%");
		expect(top()).toMatchObject({ name: "result", params: { taken } });
		await unmount();
		await open("disambiguate", { ...CHOICE, taken });
		await press(t("en", "disambiguate.noneOfThese"));
		expect(top()).toMatchObject({ name: "nomatch", params: { taken } });
		await unmount();
		await open("nomatch", { ...SCAN, taken });
		expect(sheet.props).toMatchObject({ taken });
	});

	it("still knows the group when none of the species is right, but not once one is picked", async () => {
		await open("disambiguate", { ...CHOICE, wider: FAMILY });
		await press(t("en", "disambiguate.noneOfThese"));
		expect(top()).toMatchObject({ name: "nomatch", params: { wider: FAMILY } });
		await unmount();
		await open("disambiguate", { ...CHOICE, wider: FAMILY });
		await press("40%");
		expect(top().name).toBe("result");
		expect(top().params).not.toHaveProperty("wider");
	});
});
