import { PB } from "@/tokens/pb";

export type RegionStatus = "installed" | "available" | { downloading: number };

/**
 * Static region descriptor. The display strings (`name`, `sub`,
 * `tagline`, family labels, why-blurbs, model notes) all live in the
 * translation packs under `regions.list.<id>` and `regions.detail.<id>`.
 * Only the language-invariant bits — id, emoji, size, color — stay here.
 */
export type Region = {
	id: string;
	emoji: string;
	/** Total download in MB: model + species list + icons + map. */
	size: number;
	/** Part of `size` that is the offline map (MB); 0 when the region has no map yet. */
	mapSize: number;
	color: string;
};

/**
 * Regions that have a real pack. Keep in sync with `packs/manifest.json`
 * (a test enforces it); every other region renders as "coming soon".
 */
export const AVAILABLE_REGION_IDS: ReadonlySet<string> = new Set(["eu-ce", "na"]);

/** The pack to offer first: North America by the phone's time zone, Europe for everyone else. */
export function suggestedRegionId(timeZone: string | undefined): string {
	return timeZone?.startsWith("America/") ? "na" : "eu-ce";
}

export const REGIONS: Region[] = [
	{ id: "eu-ce", emoji: "🌿", size: 91, mapSize: 56, color: PB.green },
	{ id: "na", emoji: "🍁", size: 80, mapSize: 45, color: PB.orange },
	{ id: "eu-uk", emoji: "🇬🇧", size: 62, mapSize: 0, color: PB.green },
	{ id: "eu-md", emoji: "🫒", size: 96, mapSize: 0, color: PB.blue },
	{ id: "sa-am", emoji: "🦋", size: 218, mapSize: 0, color: PB.purple },
	{ id: "oc-au", emoji: "🦘", size: 142, mapSize: 0, color: PB.pink },
	{ id: "as-se", emoji: "🌴", size: 168, mapSize: 0, color: PB.red },
];

/**
 * Translation-key suffix for a family row inside a region. The full key
 * is `regions.detail.<regionId>.fam.<famKey>`.
 */
type RegionFamily = { key: string; count: number; color: string };

/**
 * Translation-key suffix for the "why included" tooltip on a sample
 * species; full key is `regions.detail.<regionId>.why.<bugId>`.
 */
type RegionSample = { id: string; whyKey: string };

export type RegionDetail = {
	id: string;
	emoji: string;
	color: string;
	species: number;
	size: number;
	version: string;
	updated: string;
	families: RegionFamily[];
	samples: RegionSample[];
	/** Note count — text resolved from `regions.detail.<id>.notes.<i>`. */
	noteCount: number;
};

export const REGION_DETAILS: Record<string, RegionDetail> = {
	"eu-ce": {
		id: "eu-ce",
		emoji: "🌿",
		color: PB.green,
		species: 1075,
		size: 91,
		version: "v2026.12",
		updated: "Dec 27, 2026",
		families: [
			{ key: "lep", count: 447, color: PB.purple },
			{ key: "col", count: 155, color: PB.green },
			{ key: "hem", count: 96, color: PB.blue },
			{ key: "hym", count: 84, color: PB.yellow },
			{ key: "odo", count: 47, color: PB.red },
			{ key: "oth", count: 246, color: PB.orange },
		],
		samples: [
			{ id: "peac", whyKey: "peac" },
			{ id: "swal", whyKey: "swal" },
			{ id: "stag", whyKey: "stag" },
			{ id: "lady", whyKey: "lady" },
			{ id: "hcat", whyKey: "hcat" },
			{ id: "bdam", whyKey: "bdam" },
		],
		noteCount: 3,
	},
	na: {
		id: "na",
		emoji: "🍁",
		color: PB.orange,
		species: 1194,
		size: 80,
		version: "v2026.12",
		updated: "Dec 27, 2026",
		families: [
			{ key: "lep", count: 503, color: PB.purple },
			{ key: "hym", count: 116, color: PB.yellow },
			{ key: "hem", count: 112, color: PB.blue },
			{ key: "col", count: 101, color: PB.green },
			{ key: "odo", count: 79, color: PB.red },
			{ key: "oth", count: 283, color: PB.orange },
		],
		samples: [
			{ id: "danaus-plexippus", whyKey: "monarch" },
			{ id: "papilio-glaucus", whyKey: "tiger" },
			{ id: "actias-luna", whyKey: "luna" },
			{ id: "bombus-impatiens", whyKey: "bumble" },
			{ id: "argiope-aurantia", whyKey: "garden" },
			{ id: "lycorma-delicatula", whyKey: "lantern" },
		],
		noteCount: 3,
	},
};
