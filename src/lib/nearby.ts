import { useEffect, useMemo, useState } from "react";
import { localTable, type Position, placeFactor } from "@/ai/place";
import type { Bug } from "@/data/bugs";
import { getPackData } from "@/data/regionPacks";
import { PEAK, seasonLevels } from "@/data/speciesFacts";
import { roughPosition } from "@/lib/roughPosition";
import { useBugs } from "@/lib/useBugs";
import { useAppStore, useCurrentRoute } from "@/store/useAppStore";

/** Seen here at least about half as often as where it is seen most. Gives Warsaw 106 species in May, 187 in July. */
const LIKELY = 0.5;

/** The species to look for in one place and month (0 = January), the likeliest first. */
export function speciesNear(
	bugs: readonly Bug[],
	labelMap: Readonly<Record<string, number>>,
	table: string,
	month: number,
): Bug[] {
	return bugs
		.map((bug) => {
			const place = placeFactor(table, labelMap[bug.latin]);
			const level = seasonLevels(bug)?.[month] ?? 0;
			return { bug, score: place >= LIKELY && level >= PEAK ? place * level : 0 };
		})
		.filter((x) => x.score > 0)
		.sort((a, b) => b.score - a.score)
		.map((x) => x.bug);
}

/** `speciesNear` for here and now. Null while the place, or what lives there, isn't known. */
export function useSpeciesNear(): Bug[] | null {
	const region = useAppStore((s) => s.activeRegion);
	const labelMap = useAppStore((s) => s.activeLabelMap);
	const bugs = useBugs();
	const route = useCurrentRoute();
	const [at, setAt] = useState<Position | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: Home and the Dex stay mounted, so look again on every visit.
	useEffect(() => {
		void roughPosition().then(setAt);
	}, [route]);
	const table = localTable(region ? getPackData(region)?.places : undefined, at);
	const month = new Date().getMonth();
	return useMemo(() => (table ? speciesNear(bugs, labelMap, table, month) : null), [bugs, labelMap, table, month]);
}
