import type { Candidate } from "@/ai";
import { type Bug, findBug } from "@/data/bugs";

/** Sure enough to name a wider group: its species' scores add up to at least this. */
const WIDER_SURE = 0.8;

/** What is known when the species isn't: the latin name of the narrowest sure group, and the groups above it. */
export type WiderAnswer =
	| { level: "genus" | "family"; latin: string; family: string; order: string }
	| { level: "order"; latin: string; order: string };

/** Groups a species belongs to, narrowest first. A few model labels are a whole family or order, so have no genus. */
function groupsOf({ latin, facts }: Bug): WiderAnswer[] {
	const { fa: family, o: order } = facts ?? {};
	if (!order) return [];
	const groups: WiderAnswer[] = [{ level: "order", latin: order, order }];
	if (family) {
		groups.unshift({ level: "family", latin: family, family, order });
		if (latin !== family) groups.unshift({ level: "genus", latin: latin.split(" ")[0]!, family, order });
	}
	return groups;
}

/**
 * The narrowest group (genus, then family, then order) that the scores of all species add up to.
 * Labels of species this region's pack doesn't have aren't counted: their family isn't known here.
 */
export function widerAnswer(
	scores: readonly Candidate[],
	find: (bugId: string) => Bug | undefined = findBug,
): WiderAnswer | null {
	const sums = new Map<string, { group: WiderAnswer; sum: number }>();
	for (const { bugId, confidence } of scores) {
		const bug = find(bugId);
		for (const group of bug ? groupsOf(bug) : []) {
			const key = `${group.level} ${group.latin}`;
			sums.set(key, { group, sum: (sums.get(key)?.sum ?? 0) + confidence });
		}
	}
	const sure = [...sums.values()].filter(({ sum }) => sum >= WIDER_SURE - 1e-9).map(({ group }) => group);
	return (["genus", "family", "order"] as const).flatMap((level) => sure.filter((g) => g.level === level))[0] ?? null;
}
