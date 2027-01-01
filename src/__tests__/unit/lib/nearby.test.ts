import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { pack, roughPosition } = vi.hoisted(() => ({
	pack: { places: undefined as PackPlaces | undefined },
	roughPosition: vi.fn<() => Promise<Position | null>>(),
}));
vi.mock("@/lib/roughPosition", () => ({ roughPosition }));
vi.mock("@/data/regionPacks", async (original) => ({ ...(await original<object>()), getPackData: () => pack }));

import type { PackPlaces, Position } from "@/ai/place";
import { type Bug, findBug, mergeBugs } from "@/data/bugs";
import { speciesNear, useSpeciesNear } from "@/lib/nearby";
import { useAppStore } from "@/store/useAppStore";
import { change, mountHook } from "../../mount";

const LADY = findBug("lady")!;

/** One digit per month, 9 in the busiest; in a place table "#" is hardly ever seen. */
const bug = (id: string, m?: string): Bug => ({ ...LADY, id, latin: id, facts: m ? { m } : undefined }) as Bug;
const SPRING = "000899000000";
const SUMMER = "000016996100";
const JULY = 6;

describe("speciesNear", () => {
	const bugs = [
		bug("spring", SPRING),
		bug("summer", SUMMER),
		bug("late", "000000599400"),
		bug("elsewhere", SUMMER),
		bug("undated"),
		bug("unknown to the model", SUMMER),
	];
	const labelMap = { spring: 0, summer: 1, late: 2, elsewhere: 3, undated: 4 };

	it("lists what is likely here in this month, the likeliest first", () => {
		expect(speciesNear(bugs, labelMap, "}}}#}", JULY).map((b) => b.id)).toEqual(["summer", "late"]);
		expect(speciesNear(bugs, labelMap, "}}}#}", 3).map((b) => b.id)).toEqual(["spring"]);
	});

	it("is empty in winter", () => {
		expect(speciesNear(bugs, labelMap, "}}}#}", 0)).toEqual([]);
	});
});

describe("useSpeciesNear", () => {
	const near = async () => {
		const hook = await mountHook(() => useSpeciesNear(), undefined);
		await change(() => undefined); // the position arrives
		const ids = hook.now?.map((b) => b.id) ?? null;
		await hook.unmount();
		return ids;
	};
	const install = (places: PackPlaces | undefined) => {
		pack.places = places;
		useAppStore.setState({ activeRegion: "eu", activeLabelMap: { [LADY.latin]: 0 } });
	};
	const SQUARE = { default: "}", cells: { "8144": "}" } };

	beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-10T12:00") }));
	afterEach(() => vi.useRealTimers());

	it("goes by where the phone is, this month", async () => {
		mergeBugs([{ ...LADY, facts: { m: SUMMER } } as Bug]);
		install(SQUARE);
		roughPosition.mockResolvedValue({ lat: 52.2, lng: 21 });
		expect(await near()).toEqual(["lady"]);
		vi.setSystemTime(new Date("2026-01-10T12:00"));
		expect(await near()).toEqual([]);
	});

	it("is null where nobody knows: without a position, in a square with few sightings, or with an older pack", async () => {
		install(SQUARE);
		roughPosition.mockResolvedValue(null);
		expect(await near()).toBeNull();
		roughPosition.mockResolvedValue({ lat: 0, lng: 0 });
		expect(await near()).toBeNull();
		install(undefined);
		roughPosition.mockResolvedValue({ lat: 52.2, lng: 21 });
		expect(await near()).toBeNull();
	});
});
