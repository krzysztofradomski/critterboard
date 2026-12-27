import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

type Button = { text: string; onPress?: () => void };
const { alert } = vi.hoisted(() => ({ alert: vi.fn<(title: string, body: string, buttons: Button[]) => void>() }));
vi.mock("react-native", () => ({ Alert: { alert }, Platform: { OS: "ios" } }));

import { backend } from "@/backend";
import { usePublishCatch } from "@/backend/hooks";
import { useOnlineActions } from "@/backend/useOnlineActions";
import { EMPTY_ONLINE, useAppStore } from "@/store/useAppStore";

const screens: { actions: ReturnType<typeof useOnlineActions>; publish: ReturnType<typeof usePublishCatch> }[] = [];
function Screen() {
	const actions = useOnlineActions();
	const publish = usePublishCatch();
	screens.push({ actions, publish });
	return null;
}

const state = () => useAppStore.getState();

/** Switch Network off and answer "Keep, hidden". */
function keepHidden() {
	screens[0]!.actions.setNetwork(false);
	alert.mock.lastCall![2][1]!.onPress!();
}

beforeEach(() => {
	vi.restoreAllMocks();
	screens.length = 0;
	useAppStore.setState((s) => ({
		online: { ...EMPTY_ONLINE, since: 1, hasData: true },
		catchLog: [{ id: "lady", at: 10, lat: 50, lng: 19 }],
		profile: { ...s.profile, networkOn: true, locationShareOn: true },
	}));
	renderToStaticMarkup(createElement(Screen));
});

it("a catch added while the profile is being hidden stays on the phone", async () => {
	const sent = vi.spyOn(backend, "publishCatch").mockResolvedValue();
	vi.spyOn(backend, "clearLocations").mockResolvedValue();
	let hidden = () => {};
	vi.spyOn(backend, "syncProfile").mockImplementation(
		() =>
			new Promise((resolve) => {
				hidden = resolve;
			}),
	);
	keepHidden();
	await vi.waitFor(() => expect(state().online.clearLocationsOwed).toBe(false));
	expect(state().profile).toMatchObject({ networkOn: false, locationShareOn: false });
	expect(state().online.hideOwed).toBe(true); // also when the app is closed before the answer
	screens[0]!.publish("lady", 10, 50, 19);
	hidden();
	await vi.waitFor(() => expect(state().online.hideOwed).toBe(false));
	expect(sent).not.toHaveBeenCalled();
});

it("a cleanup that fails stays owed, says so, and Network is off all the same", async () => {
	vi.spyOn(backend, "syncProfile").mockRejectedValue(new Error("offline"));
	vi.spyOn(backend, "clearLocations").mockRejectedValue(new Error("offline"));
	keepHidden();
	await vi.waitFor(() => expect(state().toast?.icon).toBe("⚠️"));
	expect(state().online).toMatchObject({ hideOwed: true, clearLocationsOwed: true });
	expect(state().profile.networkOn).toBe(false);
});
