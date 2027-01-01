import { describe, expect, it } from "vitest";

import { resultAction } from "@/lib/resultAction";

describe("resultAction (Result main button)", () => {
	it("adds a fresh scan of a new species", () => {
		expect(resultAction({ inDex: false, repeat: false, fresh: true, newDay: true })).toBe("add");
	});
	it("logs a species the model already caught once a day, and shares it after that", () => {
		expect(resultAction({ inDex: true, repeat: true, fresh: true, newDay: true })).toBe("again");
		expect(resultAction({ inDex: true, repeat: true, fresh: true, newDay: false })).toBe("share");
		expect(resultAction({ inDex: true, repeat: true, fresh: false, newDay: true })).toBe("share");
	});
	it("lets the model add a species that was only ever named by hand, so it can earn XP", () => {
		expect(resultAction({ inDex: true, repeat: false, fresh: true, newDay: false })).toBe("add");
	});
	it("shares a self-named species opened from the Dex, and hunts one never caught", () => {
		expect(resultAction({ inDex: true, repeat: false, fresh: false, newDay: true })).toBe("share");
		expect(resultAction({ inDex: false, repeat: false, fresh: false, newDay: true })).toBe("hunt");
	});
});
