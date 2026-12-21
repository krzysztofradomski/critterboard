import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { isTextOnly } from "@/components/isTextOnly";

describe("isTextOnly", () => {
	it("treats a string, a number and mixed text like `✨ {label}` as text", () => {
		expect(isTextOnly("←")).toBe(true);
		expect(isTextOnly(3)).toBe(true);
		// What JSX makes of `✨ {t("quests.dialog.claim")}`: React Native crashes if it is not wrapped in <Text>.
		expect(isTextOnly(["✨ ", "Claim 50 XP"])).toBe(true);
	});

	it("leaves elements to render themselves", () => {
		expect(isTextOnly(createElement("View"))).toBe(false);
		expect(isTextOnly(["✨ ", createElement("View", { key: "v" })])).toBe(false);
		expect(isTextOnly(null)).toBe(false);
	});
});
