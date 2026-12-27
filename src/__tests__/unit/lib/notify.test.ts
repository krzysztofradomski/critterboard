import * as Notifications from "expo-notifications";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-notifications", () => ({
	SchedulableTriggerInputTypes: { DATE: "date" },
	setNotificationHandler: vi.fn(),
	cancelScheduledNotificationAsync: vi.fn(async () => undefined),
	getPermissionsAsync: vi.fn(async () => ({ granted: true })),
	scheduleNotificationAsync: vi.fn(async () => "id"),
}));

import { syncStreakNudge } from "@/lib/notify";

const at = (iso: string) => new Date(iso).getTime(); // local time

/** When the reminder is set for, given the catches and the time now; null when there is none. */
async function reminder(caught: string[], now: string): Promise<Date | null> {
	const catchLog = caught.map((c) => ({ id: "hcat", at: at(c) }));
	await syncStreakNudge({ catchLog, persona: "larva", lang: "en" }, at(now));
	const trigger = vi.mocked(Notifications.scheduleNotificationAsync).mock.lastCall?.[0].trigger;
	return trigger && typeof trigger === "object" && "date" in trigger ? new Date(trigger.date) : null;
}

beforeEach(() => vi.clearAllMocks());

describe("streak reminder", () => {
	it("comes tomorrow at 18:00 for a player who caught something today", async () => {
		expect(await reminder(["2026-07-15T10:00"], "2026-07-15T10:01")).toEqual(new Date("2026-07-16T18:00"));
		expect(await reminder(["2026-07-15T19:00"], "2026-07-15T19:01")).toEqual(new Date("2026-07-16T18:00"));
	});

	it("comes today at 18:00 while today has no catch yet", async () => {
		expect(await reminder(["2026-07-14T10:00"], "2026-07-15T10:00")).toEqual(new Date("2026-07-15T18:00"));
	});

	it("isn't set without a streak or without permission", async () => {
		expect(await reminder(["2026-07-10T10:00"], "2026-07-15T10:00")).toBeNull();
		vi.mocked(Notifications.getPermissionsAsync).mockResolvedValueOnce({
			granted: false,
		} as Notifications.NotificationPermissionsStatus);
		expect(await reminder(["2026-07-15T10:00"], "2026-07-15T10:01")).toBeNull();
	});
});
