import { describe, expect, it, vi } from "vitest";

import { askPermission } from "@/lib/permission";

describe("askPermission", () => {
	const reply = (granted: boolean, canAskAgain: boolean) => async () => ({ granted, canAskAgain });

	it("a first denial is reported as blocked, without jumping to the system settings", async () => {
		const openSettings = vi.fn();
		expect(await askPermission(reply(false, false), false, openSettings)).toEqual({ granted: false, blocked: true });
		expect(openSettings).not.toHaveBeenCalled();
	});

	it("asking again once blocked opens the system settings, the only place left to allow it", async () => {
		const openSettings = vi.fn();
		await askPermission(reply(false, false), true, openSettings);
		expect(openSettings).toHaveBeenCalledOnce();
	});

	it("picks up a permission allowed in the settings meanwhile", async () => {
		const openSettings = vi.fn();
		expect(await askPermission(reply(true, true), true, openSettings)).toEqual({ granted: true, blocked: false });
		expect(openSettings).not.toHaveBeenCalled();
	});

	it("a request that throws counts as not allowed, and can be tried again", async () => {
		const failing = () => Promise.reject(new Error("no module"));
		expect(await askPermission(failing, false, vi.fn())).toEqual({ granted: false, blocked: false });
	});
});
