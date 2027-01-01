import { shareAsync } from "expo-sharing";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { add, chat, prepare } = vi.hoisted(() => ({ add: vi.fn(), chat: { available: false }, prepare: vi.fn() }));
vi.mock("react-native", async () => (await import("../../screen")).reactNative);
vi.mock("@/ai/appleChat", () => ({ chatOffered: () => chat.available }));
vi.mock("@/lib/useChatAvailability", () => ({ useChatAvailability: () => undefined }));
vi.mock("@/lib/useAddCatch", () => ({ useAddCatch: () => add }));
vi.mock("@/lib/prepareSearchPhoto", () => ({ prepareSearchPhoto: prepare }));
// Parts with their own native views; each is its own file.
vi.mock("@/components/ImageSearchCard", () => ({ ImageSearchCard: () => null }));
type Sheet = { visible: boolean; onClose: () => void };
const sheets = vi.hoisted(() => ({}) as Record<"nameIt" | "photo", Sheet>);
vi.mock("@/components/NameItSheet", () => ({
	NameItSheet: (props: Sheet) => {
		sheets.nameIt = props;
		return null;
	},
}));
vi.mock("@/components/PhotoLightbox", () => ({
	PhotoLightbox: (props: Sheet) => {
		sheets.photo = props;
		return null;
	},
}));

import { findBug } from "@/data/bugs";
import { t } from "@/i18n";
import { bugName } from "@/i18n/helpers";
import type { CatchEvent } from "@/lib/streak";
import type { RouteParamMap } from "@/navigation/routes";
import { Result } from "@/screens/Result";
import { useAppStore } from "@/store/useAppStore";
import { change, mount } from "../../mount";
import { button, parts, press, reactNative, shows } from "../../screen";

const FRESH = useAppStore.getInitialState();
const LADY = findBug("lady")!;
const NAME = bugName("en", "lady");
const say = (key: string, vars?: Record<string, string | number>) => t("en", key, vars);
const top = () => {
	const { stack } = useAppStore.getState();
	return stack[stack.length - 1]!;
};

/** What a scan of a ladybird passes on. */
const SCAN = {
	id: "lady",
	conf: 92,
	sure: true,
	photoUri: "file:///shot.jpg",
	top3: ["lady", "harl"],
	top3p: [0.92, 0.03],
};

let unmount = async () => {};
async function open(params: RouteParamMap["result"], caught: CatchEvent[] = []) {
	useAppStore.setState({ catchLog: caught, dex: new Set(caught.map((c) => c.id)) });
	useAppStore.getState().go("result", params);
	({ unmount } = await mount(createElement(Result)));
}

beforeEach(() => {
	vi.clearAllMocks();
	chat.available = false;
	prepare.mockResolvedValue({ uri: "file:///clean.jpg" });
	useAppStore.setState(FRESH);
});
afterEach(() => unmount());

describe("a fresh scan", () => {
	it("shows the photo, the species and how sure the model is", async () => {
		await open(SCAN);
		expect(parts("Image").map((p) => p.source)).toEqual([{ uri: "file:///shot.jpg" }]);
		expect(shows(NAME)).toBe(true);
		expect(shows(LADY.latin)).toBe(true);
		expect(shows("92%")).toBe(true);
		expect(shows(`+${LADY.xp} XP`)).toBe(true);
	});

	it("says it is identified only when the model is sure", async () => {
		await open(SCAN);
		expect(shows(say("result.headTitle"))).toBe(true);
		await unmount();
		// Picked by the player from the "not quite sure" list.
		await open({ ...SCAN, conf: 45, sure: undefined });
		expect(shows(say("result.headTitle"))).toBe(false);
		expect(shows(say("disambiguate.headTitle"))).toBe(true);
		expect(button(say("result.addToDex"))).toBeDefined();
	});

	it("is added once: the button stays, and doesn't turn into Share under the finger", async () => {
		await open(SCAN);
		await press(say("result.addToDex"));
		expect(add).toHaveBeenCalledExactlyOnceWith(LADY, "file:///shot.jpg", { name: NAME });
		await change(() => useAppStore.setState({ dex: new Set(["lady"]), catchLog: [{ id: "lady", at: 5 }] }));
		expect(button(say("result.addToDex"))).toBeDefined();
		expect(button(say("result.share"))).toBeUndefined();
	});

	it("shares the photo for training only while the player leaves the box ticked", async () => {
		useAppStore.setState({ profile: { ...FRESH.profile, networkOn: true, trainingShareOn: true } });
		await open(SCAN);
		await press(say("result.addToDex"));
		expect(add.mock.lastCall![2]).toMatchObject({ share: { kind: "confirmed", top3: SCAN.top3, top3p: SCAN.top3p } });
		await press("☑");
		await press(say("result.addToDex"));
		expect(add.mock.lastCall![2]).toEqual({ name: NAME });
	});

	it.each([
		["the photo opens full screen", "result.openPhoto", "photo"],
		["the player can name the species when the model is wrong", "nameIt.link", "nameIt"],
	] as const)("%s, and closes again", async (_label, link, sheet) => {
		await open(SCAN);
		expect(sheets[sheet].visible).toBe(false);
		await press(say(link));
		expect(sheets[sheet].visible).toBe(true);
		await change(() => sheets[sheet].onClose());
		expect(sheets[sheet].visible).toBe(false);
	});

	it("less sure than the player accepts is not added", async () => {
		await open({ ...SCAN, conf: 20 });
		await press(say("result.addToDex"));
		expect(add).not.toHaveBeenCalled();
		expect(useAppStore.getState().toast?.text).toBe(say("result.tooUnsure", { min: 33 }));
	});
});

describe("a scan of a species the model already caught", () => {
	const DAY = 86_400_000;
	const earlier: CatchEvent = { id: "lady", at: Date.now() - 2 * DAY };

	it("can be added as seen again, or shared", async () => {
		await open(SCAN, [earlier]);
		expect(button(say("result.addToDex"))).toBeUndefined();
		await press(say("result.share"));
		expect(add).not.toHaveBeenCalled();
		await press(say("result.again"));
		expect(add).toHaveBeenCalledExactlyOnceWith(LADY, "file:///shot.jpg", { name: NAME });
		// The button stays, and doesn't turn into another one under the finger.
		await change(() => useAppStore.setState({ catchLog: [earlier, { id: "lady", at: Date.now(), again: true }] }));
		expect(button(say("result.again"))).toBeDefined();
	});

	it("is only shared when it was already seen that day", async () => {
		await open(SCAN, [{ ...earlier, at: Date.now() }]);
		expect(button(say("result.again"))).toBeUndefined();
		expect(button(say("result.share"))).toBeDefined();
	});

	it("goes by the day of a library photo; one without a date can't be told from a photo added before", async () => {
		const photo = (at: number | null) => ({ ...SCAN, taken: { at, place: null } });
		await open(photo(earlier.at), [earlier]);
		expect(button(say("result.again"))).toBeUndefined();
		await unmount();
		await open(photo(null), [earlier]);
		expect(button(say("result.again"))).toBeUndefined();
		await unmount();
		await open(photo(earlier.at - 30 * DAY), [earlier]);
		expect(button(say("result.again"))).toBeDefined();
	});
});

describe("a species opened without a scan", () => {
	const CAUGHT: CatchEvent = {
		id: "lady",
		at: Date.UTC(2026, 6, 15, 12),
		lat: 50,
		lng: 19,
		photoUri: "file:///mine.jpg",
	};

	it("not caught yet is one to hunt", async () => {
		await open({ id: "lady" });
		expect(button(say("result.addToDex"))).toBeUndefined();
		await press(say("home.hunt"));
		expect(top()).toMatchObject({ name: "scan", params: { hint: "lady" } });
	});

	it("caught shows its own photo, day and place, and can be shared", async () => {
		await open({ id: "lady" }, [CAUGHT]);
		expect(parts("Image").map((p) => p.source)).toEqual([{ uri: "file:///mine.jpg" }]);
		expect(shows("July 15, 2026")).toBe(true);
		await press(say("result.share"));
		expect(reactNative.Share.share).toHaveBeenCalledExactlyOnceWith({
			message: say("result.shareText", { name: NAME, latin: LADY.latin, emoji: LADY.emoji }),
			url: "file:///clean.jpg",
		});
		expect(prepare).toHaveBeenCalledExactlyOnceWith("file:///mine.jpg", false);
		await press(say("result.showOnMap"));
		expect(top()).toMatchObject({ name: "map", params: { focus: { lat: 50, lng: 19 } } });
	});

	it("shares the photo on Android too, where React Native can only share text", async () => {
		reactNative.Platform.OS = "android";
		try {
			await open({ id: "lady" }, [CAUGHT]);
			await press(say("result.share"));
			expect(shareAsync).toHaveBeenCalledExactlyOnceWith("file:///clean.jpg", {
				mimeType: "image/jpeg",
				dialogTitle: expect.stringContaining(NAME),
			});
			expect(reactNative.Share.share).not.toHaveBeenCalled();
		} finally {
			reactNative.Platform.OS = "ios";
		}
	});

	it("never shares the original photo, which can say where it was taken: only text if it can't be cleaned", async () => {
		prepare.mockRejectedValue(new Error("unreadable"));
		await open({ id: "lady" }, [CAUGHT]);
		await press(say("result.share"));
		expect(reactNative.Share.share).toHaveBeenCalledExactlyOnceWith({
			message: say("result.shareText", { name: NAME, latin: LADY.latin, emoji: LADY.emoji }),
		});
	});

	it.each(["en", "pl", "de", "es"] as const)("the shared text says where the app is (%s)", (language) => {
		expect(t(language, "result.shareText")).toMatch(/https:\/\/critterboard\.app/);
	});

	it("seen more often lists the later sightings, each with its own day and place", async () => {
		const again = { id: "lady", again: true as const };
		await open({ id: "lady" }, [
			CAUGHT,
			{ ...again, at: Date.UTC(2026, 7, 2, 12), lat: 41, lng: 2 },
			{ ...again, at: Date.UTC(2026, 7, 3, 12), takenAt: Date.UTC(2025, 5, 1, 12) },
		]);
		expect(shows("July 15, 2026")).toBe(true);
		expect(shows(say("result.seenTimes", { n: 3 }))).toBe(true);
		expect(shows("August 2, 2026")).toBe(true);
		expect(shows("June 1, 2025")).toBe(true);
		await press("August 2, 2026");
		expect(top()).toMatchObject({ name: "map", params: { focus: { lat: 41, lng: 2 } } });
	});

	it("named by the player says so, and shows no XP, as it earned none", async () => {
		await open({ id: "lady" }, [{ ...CAUGHT, source: "manual" }]);
		expect(shows(say("nameIt.tag"))).toBe(true);
		expect(shows(" XP")).toBe(false);
	});

	it("is deleted from the Dex only after the player confirms", async () => {
		await open({ id: "lady" }, [CAUGHT]);
		await press(say("result.removeFromDex"));
		expect(useAppStore.getState().dex).toContain("lady");
		const [cancel, remove] = reactNative.Alert.alert.mock.lastCall![2];
		expect(cancel!.onPress).toBeUndefined();
		await change(() => remove!.onPress!());
		expect(useAppStore.getState()).toMatchObject({ dex: new Set(), catchLog: [] });
		expect(top().name).toBe("dex");
	});
});

it("the guide can be asked more only where chat runs", async () => {
	const { name } = (await import("@/personas")).getPersona("en", FRESH.persona);
	const ask = say("result.askCta", { name: name.split(" ").pop()!.toUpperCase() });
	await open(SCAN);
	expect(button(ask)).toBeUndefined();
	await unmount();
	chat.available = true;
	await open(SCAN);
	await press(ask);
	expect(top()).toMatchObject({ name: "chat", params: { topic: NAME } });
});
