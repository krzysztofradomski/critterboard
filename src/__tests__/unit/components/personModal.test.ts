import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => (await import("../../screen")).reactNative);
vi.mock("@/components/ModalShell", () => ({
	ModalShell: ({ visible, children }: { visible: boolean; children: ReactNode }) => (visible ? children : null),
}));

import { backend, type FriendNode, type FriendsPage } from "@/backend";
import { FriendsPanel } from "@/components/FriendsPanel";
import { type Person, PersonModal } from "@/components/PersonModal";
import { t } from "@/i18n";
import { levelFromXp } from "@/lib/level";
import { useAppStore } from "@/store/useAppStore";
import { change, mount } from "../../mount";
import { button, press, reactNative, shows } from "../../screen";

const FRESH = useAppStore.getInitialState();
const say = (key: string, vars?: Record<string, string | number>) => t("en", key, vars);
const BEN: Person = { userId: "player_7f3a", displayName: "Ben", avatarEmoji: "🐞", xp: 300, rank: 4, catches: 12 };

const LEVEL = say("person.level", { level: levelFromXp(BEN.xp).level });

let unmount = async () => {};
const onClose = vi.fn();
const onBlocked = vi.fn();
async function open(person: Person, weekly = false) {
	({ unmount } = await mount(createElement(PersonModal, { person, weekly, onClose, onBlocked })));
}
/** Answer the question on the screen with its last button. */
async function confirm() {
	const buttons = reactNative.Alert.alert.mock.lastCall![2];
	await change(() => buttons[buttons.length - 1]!.onPress?.());
}

beforeEach(() => {
	vi.restoreAllMocks();
	reactNative.Alert.alert.mockClear();
	onClose.mockClear();
	onBlocked.mockClear();
	useAppStore.setState({ ...FRESH, profile: { ...FRESH.profile, networkOn: true } });
});
afterEach(() => unmount());

describe("another player's card", () => {
	it("shows what the server says about them, and nothing else", async () => {
		await open({ ...BEN, country: "PL" });
		for (const text of ["Ben", "🐞", "300", "12", say("person.rank", { rank: 4 }), LEVEL]) {
			expect(shows(text), text).toBe(true);
		}
	});

	it("leaves out what isn't known: rank, species, a hidden country", async () => {
		await open({ userId: "x", displayName: "Cat", xp: 0, rank: null, country: "private" });
		expect(shows("#")).toBe(false);
		expect(shows(say("person.stat.species"))).toBe(false);
		expect(shows("private")).toBe(false);
	});

	it("doesn't take a week's XP for a level", async () => {
		await open(BEN, true);
		expect(shows(say("person.stat.xpWeek"))).toBe(true);
		expect(shows(LEVEL)).toBe(false);
	});

	it("offers nothing to do about yourself", async () => {
		await open({ ...BEN, isSelf: true });
		for (const key of ["friends.follow", "person.report", "person.block"]) expect(button(say(key))).toBeUndefined();
	});

	it("follows the player, not their name", async () => {
		const follow = vi.spyOn(backend, "follow").mockResolvedValue();
		await open(BEN);
		await press(say("friends.follow"));
		expect(follow).toHaveBeenCalledExactlyOnceWith("player_7f3a");
		expect(button(say("friends.following"))).toBeDefined();
	});

	it("sends a report with its reason, and thanks for it", async () => {
		const report = vi.spyOn(backend, "report").mockResolvedValue();
		await open(BEN);
		await press(say("person.report"));
		await press(say("person.reason.name"));
		expect(report).toHaveBeenCalledExactlyOnceWith("player_7f3a", "name");
		expect(useAppStore.getState().toast?.text).toBe(say("person.reported"));
		expect(onClose).toHaveBeenCalledOnce();
	});

	it("blocks only after a yes, stops following, and the list is loaded again", async () => {
		const block = vi.spyOn(backend, "block").mockResolvedValue();
		useAppStore.setState({ followed: new Set(["player_7f3a"]) });
		await open(BEN);
		await press(say("person.block"));
		expect(block).not.toHaveBeenCalled();
		await confirm();
		expect(block).toHaveBeenCalledExactlyOnceWith("player_7f3a");
		expect(useAppStore.getState().followed.size).toBe(0);
		expect(onBlocked).toHaveBeenCalledOnce();
		expect(onClose).toHaveBeenCalledOnce();
	});

	it("says so when the server can't be reached, and blocks nobody", async () => {
		vi.spyOn(backend, "block").mockRejectedValue(new Error("offline"));
		useAppStore.setState({ followed: new Set(["player_7f3a"]) });
		await open(BEN);
		await press(say("person.block"));
		await confirm();
		expect(useAppStore.getState().toast?.text).toBe(say("person.failed"));
		expect(useAppStore.getState().followed.size).toBe(1);
		expect(onBlocked).not.toHaveBeenCalled();
	});
});

describe("the players one blocked", () => {
	it("are listed apart and can be let back in", async () => {
		const ben: FriendNode = { ...BEN, rank: null, rankDelta: null, rel: "none" };
		let blocked = [ben];
		vi.spyOn(backend, "fetchFriends").mockImplementation(async (scope) => {
			const entries = scope === "blocked" ? blocked : [];
			return { scope, entries, totalCount: entries.length, fetchedAt: 0, nextCursor: null } satisfies FriendsPage;
		});
		const unblock = vi.spyOn(backend, "unblock").mockImplementation(async () => {
			blocked = [];
		});
		({ unmount } = await mount(createElement(FriendsPanel)));
		expect(shows("Ben")).toBe(false);
		await press(say("friends.blocked"));
		expect(shows("Ben")).toBe(true);
		await press(say("friends.unblock"));
		expect(unblock).toHaveBeenCalledExactlyOnceWith("player_7f3a");
		expect(shows("Ben")).toBe(false);
		expect(shows(say("friends.blockedEmpty"))).toBe(true);
	});
});
