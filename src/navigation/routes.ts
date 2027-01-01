import type { Aim as ScanAim } from "@/ai/scanCrops";
import type { Taken } from "@/lib/roughPosition";
import type { WiderAnswer } from "@/lib/widerAnswer";

/**
 * Type-safe route table for Critterboard.
 *
 * The router itself is a tiny stack maintained by Zustand (see
 * `src/store/useAppStore.ts`). This file is the single source of truth
 * for what routes exist and what each one's params look like — so a
 * stray `nav.go('scna')` or `nav.go('result', { id: undefined })` is a
 * compile-time error.
 */

type ScanHint = string;

/** A photo from the library: the copy the picker made, and what the photo says about itself. */
export type LibraryPhoto = { uri: string; taken: Taken };

type UnsureScan = {
	photoUri?: string;
	top3?: string[];
	top3p?: number[];
	aim?: ScanAim;
	taken?: Taken;
	wider?: WiderAnswer;
};

export type RouteParamMap = {
	onboarding: undefined;
	permissions: undefined;
	home: undefined;
	/** `gallery`: open the photo picker right away. */
	scan: { hint?: ScanHint; gallery?: boolean } | undefined;
	/**
	 * top3/top3p: the model's guesses (bug ids) and their scores, offered first by "Name it yourself"
	 * and sent with a shared training photo; aim: where the scan looked (view coordinates).
	 * sure: the model was sure of a scan; without it the player picked the species.
	 * taken: when and where a photo from the library was taken; absent on a photo taken now.
	 */
	result: {
		id: string;
		photoUri?: string;
		conf?: number;
		sure?: boolean;
		top3?: string[];
		top3p?: number[];
		aim?: ScanAim;
		taken?: Taken;
	};
	chat: { topic?: string } | undefined;
	/** `near`: open on what is likely here this month. */
	dex: { near?: boolean } | undefined;
	/** `focus`: open on this point (e.g. a catch from the species card) instead of framing all pins. */
	map: { focus?: { lat: number; lng: number } } | undefined;
	me: { sub?: MeSub; tab?: "global" | "weekly" | "friends" } | undefined;
	quests: undefined;
	leaderboard: undefined;
	settings: undefined;
	/** wider: the group (genus, family or order) the model is sure of when it isn't of the species. Only shown. */
	disambiguate: (UnsureScan & { candidates?: string[]; confs?: number[] }) | undefined;
	nomatch: UnsureScan | undefined;
	/** Several photos picked at once; the screen deletes the copies when the player leaves. */
	importPhotos: { photos: LibraryPhoto[] };
	activity: undefined;
	region: { id: string };
	streak: undefined;
	openSourceLibraries: undefined;
	help: undefined;
};

export type RouteName = keyof RouteParamMap;

export type MeSub = "quests" | "leaderboard" | "settings";

/**
 * Routes that live in the bottom tab bar. Navigating to one of these
 * resets the stack so that "back from a tab" returns to home (matches
 * the prototype's behavior).
 */
const MAIN_TABS = ["home", "scan", "dex", "map", "me"] as const;
export type MainTab = (typeof MAIN_TABS)[number];

export function isMainTab(name: RouteName): name is MainTab {
	return (MAIN_TABS as readonly string[]).includes(name);
}

/**
 * `quests`, `leaderboard` and `settings` are not standalone routes —
 * they're sub-screens of the Me tab selected by the `sub` param.
 */
export const ME_SUB_ALIAS: Partial<Record<RouteName, MeSub>> = {
	quests: "quests",
	leaderboard: "leaderboard",
	settings: "settings",
};
