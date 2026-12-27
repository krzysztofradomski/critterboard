import { beforeEach, describe, expect, it, vi } from "vitest";

/** Files on the phone, and the downloads under way: each finishes when the test says so. */
const { DOC, files, downloads } = vi.hoisted(() => ({
	DOC: "file:///doc/",
	files: new Set<string>(),
	downloads: new Map<string, { starts: number; progress: (pct: number) => void; finish: () => void }>(),
}));

vi.mock("expo-file-system/legacy", () => ({
	documentDirectory: DOC,
	EncodingType: { Base64: "base64" },
	makeDirectoryAsync: async () => undefined,
	getInfoAsync: async (p: string) => ({ exists: files.has(p), size: 1000 }),
	readAsStringAsync: async () => "",
	writeAsStringAsync: async (p: string) => void files.add(p),
	deleteAsync: async (p: string) => {
		for (const f of files) if (f === p || (p.endsWith("/") && f.startsWith(p))) files.delete(f);
	},
	moveAsync: async ({ from, to }: { from: string; to: string }) => {
		files.delete(from);
		files.add(to);
	},
	createDownloadResumable: (
		url: string,
		part: string,
		_opts: object,
		onProgress: (p: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => void,
	) => {
		let resolve: (r: { status: number } | undefined) => void;
		const done = new Promise<{ status: number } | undefined>((r) => {
			resolve = r;
		});
		downloads.set(url, {
			starts: (downloads.get(url)?.starts ?? 0) + 1,
			progress: (pct) => onProgress({ totalBytesWritten: pct, totalBytesExpectedToWrite: 100 }),
			finish: () => {
				files.add(part);
				resolve({ status: 200 });
			},
		});
		return { downloadAsync: () => done, pauseAsync: async () => resolve(undefined) };
	},
}));
// The map's format check has its own tests; here any finished file will do.
vi.mock("@/map/mapPack", async (importOriginal) => {
	const mod = await importOriginal<typeof import("@/map/mapPack")>();
	const { downloadFile } = await import("@/lib/download");
	return {
		...mod,
		downloadMapPack: (id: string, pack: { mapUrl: string }, onProgress?: (pct: number) => void) =>
			downloadFile(pack.mapUrl, `${DOC}maps/${id}.pmtiles`, { onProgress }),
	};
});

import { installPack, installProgress, type RegionPack, removeAllPacks } from "@/data/regionPacks";

const MODEL = "https://x/m.pte";
const MAP = "https://x/m.pmtiles";
const pack: RegionPack = {
	id: "na",
	version: 6,
	modelUrl: MODEL,
	modelVersion: 1,
	bugs: [],
	labelMap: {},
	mapUrl: MAP,
};
const region = { id: "na", size: 80, mapSize: 45 };
const reach = (url: string) => vi.waitFor(() => expect(downloads.has(url)).toBe(true));

beforeEach(async () => {
	await removeAllPacks();
	files.clear();
	downloads.clear();
	globalThis.fetch = vi.fn(async (url: string) => ({
		ok: true,
		json: async () => (url.endsWith("manifest.json") ? { manifest: 1, packs: { na: { version: 6, url: "p" } } } : pack),
	})) as unknown as typeof fetch; // only `ok` and `json` are read
});

describe("installPack", () => {
	it("marks the region installed once its model is ready, before the map arrives", async () => {
		const onInstalled = vi.fn();
		const job = installPack(region, onInstalled);
		await reach(MODEL);
		expect(onInstalled).not.toHaveBeenCalled();
		downloads.get(MODEL)!.finish();
		await reach(MAP);
		expect(onInstalled).toHaveBeenCalledWith(pack);
		downloads.get(MAP)!.finish();
		expect(await job).toEqual({ mapFailed: false });
		expect(files).toContain(`${DOC}models/packs/na.pte`);
		expect(files).toContain(`${DOC}maps/na.pmtiles`);
	});

	it("keeps going for a screen that comes back: same job, same progress, one download", async () => {
		const first = installPack(region, vi.fn());
		await reach(MODEL);
		downloads.get(MODEL)!.progress(50);
		expect(installProgress()).toEqual({ na: 21 }); // the model is 35 of 80 MB
		expect(installPack(region, vi.fn())).toBe(first);
		downloads.get(MODEL)!.finish();
		await reach(MAP);
		downloads.get(MAP)!.finish();
		await first;
		expect(downloads.get(MODEL)!.starts).toBe(1);
		expect(installProgress()).toEqual({});
	});

	it("a wipe stops the install: nothing is marked installed and no file is left", async () => {
		const onInstalled = vi.fn();
		const job = installPack(region, onInstalled);
		await reach(MODEL);
		await removeAllPacks();
		await expect(job).rejects.toThrow();
		expect(onInstalled).not.toHaveBeenCalled();
		expect([...files]).toEqual([]);
		expect(installProgress()).toEqual({});
	});
});
