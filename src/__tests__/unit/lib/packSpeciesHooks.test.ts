import { createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const NEW_BEETLE = "late-pack-beetle";
const caught = { id: NEW_BEETLE, at: Date.now() };
const state = { catchLog: [caught], dex: new Set([caught.id]), questClaims: [] };
vi.mock("@/store/useAppStore", () => ({ useAppStore: (pick: (s: typeof state) => unknown) => pick(state) }));

import { type Bug, findBug, mergeBugs } from "@/data/bugs";
import { useBadges } from "@/lib/badges";
import { useXp } from "@/lib/level";
import { useQuests } from "@/lib/useQuests";

it("quests, badges and XP count a caught species once its pack is read, also on a screen already open", () => {
	const seen: { quests: number; badge: boolean | undefined; xp: number }[] = [];
	const late: Bug = { ...findBug("lady")!, id: NEW_BEETLE, rarity: "epic", xp: 70 };
	function Screen() {
		const [packRead, setPackRead] = useState(false);
		const quests = useQuests();
		const badge = useBadges().find((b) => b.id === "b8");
		const xp = useXp();
		seen.push({ quests: quests.filter((q) => q.progress > 0).length, badge: badge?.unlocked, xp });
		// Setting state while rendering renders the same screen again, with its memoized values kept.
		if (!packRead) {
			mergeBugs([late]);
			setPackRead(true);
		}
		return null;
	}
	renderToStaticMarkup(createElement(Screen));
	expect(seen).toHaveLength(2);
	expect(seen[0]).toMatchObject({ badge: false, xp: 0 });
	expect(seen[1]).toMatchObject({ badge: true, xp: 70 });
	expect(seen[1]!.quests).toBeGreaterThan(seen[0]!.quests);
});
