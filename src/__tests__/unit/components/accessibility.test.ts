import { createElement, type FunctionComponent, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

type A11yProps = {
	children?: ReactNode;
	accessibilityRole?: string;
	accessibilityLabel?: string;
	accessibilityState?: { checked?: boolean; selected?: boolean; disabled?: boolean };
};

// Just enough React Native to see what a screen reader is told.
vi.mock("react-native", () => ({
	StyleSheet: { create: (s: unknown) => s },
	View: ({ children }: A11yProps) => children,
	Text: ({ children }: A11yProps) => children,
	Pressable: ({ children, ...p }: A11yProps) =>
		createElement(
			"i",
			{
				role: p.accessibilityRole,
				"aria-label": p.accessibilityLabel,
				"aria-checked": p.accessibilityState?.checked,
				"aria-selected": p.accessibilityState?.selected,
				"aria-disabled": p.accessibilityState?.disabled,
			},
			children,
		),
}));
vi.mock("@/lib/haptics", () => ({ haptics: {} }));
vi.mock("@/store/useNav", () => ({ useNav: () => ({ go: vi.fn() }) }));
vi.mock("@/i18n/helpers", () => ({ useT: () => (key: string) => key }));

import { Btn } from "@/components/Btn";
import { SettingToggle } from "@/components/SettingToggle";
import { TabBar } from "@/components/TabBar";

const html = <P extends object>(c: FunctionComponent<P>, props: P) => renderToStaticMarkup(createElement(c, props));

describe("what a screen reader is told", () => {
	it("a setting is a named switch that says whether it is on", () => {
		const base = { icon: "🌐", color: "#fff", label: "Network", desc: "", onChange: vi.fn() };
		expect(html(SettingToggle, { ...base, value: true })).toContain(
			'<i role="switch" aria-label="Network" aria-checked="true" aria-disabled="false">',
		);
		expect(html(SettingToggle, { ...base, value: false, disabled: true })).toContain(
			'<i role="switch" aria-label="Network" aria-checked="false" aria-disabled="true">',
		);
	});

	it("the tab bar has named tabs and says which one is open", () => {
		const bar = html(TabBar, { active: "dex" });
		expect(bar).toContain('<i role="tab" aria-label="tabs.dex" aria-selected="true">');
		expect(bar.match(/role="tab"/g)).toHaveLength(5);
		expect(bar.match(/aria-selected="true"/g)).toHaveLength(1);
	});

	it("a button is a button, also when it is off", () => {
		expect(html(Btn, { children: "Go", disabled: true })).toContain('<i role="button" aria-disabled="true">');
	});
});
