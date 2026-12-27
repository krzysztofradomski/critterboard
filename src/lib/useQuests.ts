import { useMemo } from "react";

import { type CompletedQuest, QUEST_DETAILS, QUESTS, type Quest } from "@/data/quests";
import { type ClaimState, claimStateOf, questProgressOf } from "@/lib/quests";
import { todayKey } from "@/lib/streak";
import { useBugs } from "@/lib/useBugs";
import { useAppStore } from "@/store/useAppStore";

export type { ClaimState };

/** Every collected reward, newest first; a repeated daily quest is listed once per day. */
export function useCompletedQuests(): CompletedQuest[] {
	const claims = useAppStore((s) => s.questClaims);
	return useMemo(() => {
		const items: CompletedQuest[] = [];
		for (const { id, at } of claims) {
			const q = QUESTS.find((x) => x.id === id);
			const d = QUEST_DETAILS[id];
			if (q && d) items.push({ id, reward: q.reward, kind: q.kind, icon: d.icon, completedAt: at });
		}
		return items.sort((a, b) => b.completedAt - a.completedAt);
	}, [claims]);
}

export function useClaimState(quest: Quest): ClaimState {
	return claimStateOf(
		quest,
		useAppStore((s) => s.questClaims),
	);
}

export function useQuests(): Quest[] {
	const catchLog = useAppStore((s) => s.catchLog);
	const bugs = useBugs();
	const today = todayKey();
	// biome-ignore lint/correctness/useExhaustiveDependencies: `today` starts the daily quests over after midnight; `bugs` counts pack species once their pack is read.
	return useMemo(() => QUESTS.map((q) => ({ ...q, progress: questProgressOf(q, catchLog) })), [catchLog, today, bugs]);
}
