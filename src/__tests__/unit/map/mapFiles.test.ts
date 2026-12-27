import { beforeEach, describe, expect, it, vi } from "vitest";

/** Files on the phone, and what the map server sends (null: it never answers). */
const { DOC, files, server } = vi.hoisted(() => ({
	DOC: "file:///doc/",
	files: new Map<string, Uint8Array>(),
	server: { body: null as Uint8Array | null },
}));
vi.mock("expo-file-system/legacy", () => ({
	documentDirectory: DOC,
	EncodingType: { Base64: "base64" },
	makeDirectoryAsync: async () => undefined,
	getInfoAsync: async (p: string) => ({ exists: files.has(p), size: files.get(p)?.length, isDirectory: false }),
	readAsStringAsync: async (p: string, { position, length }: { position: number; length: number }) =>
		btoa(String.fromCharCode(...files.get(p)!.slice(position, position + length))),
	deleteAsync: async (p: string) => void files.delete(p),
	moveAsync: async ({ from, to }: { from: string; to: string }) => {
		files.set(to, files.get(from)!);
		files.delete(from);
	},
	createDownloadResumable: (_url: string, part: string) => {
		let pause = () => {};
		return {
			downloadAsync: async () => {
				if (!server.body) {
					await new Promise<void>((resolve) => {
						pause = resolve;
					});
					return undefined;
				}
				files.set(part, server.body);
				return { status: 200 };
			},
			pauseAsync: async () => pause(),
		};
	},
}));

import {
	cachedPmtilesInfo,
	downloadMapPack,
	installedMapPack,
	mapDownloading,
	readPmtilesInfo,
	removeMapPack,
} from "@/map/mapPack";

const EU = `${DOC}maps/eu.pmtiles`;
const PACK = { mapUrl: "https://x/eu.pmtiles" };

/** A whole PMTiles v3 archive: a header that says the tile data ends at byte 200, and that many bytes. */
function archive(): Uint8Array {
	const bytes = new Uint8Array(200);
	bytes.set(Array.from("PMTiles", (c) => c.charCodeAt(0)));
	bytes[7] = 3;
	bytes[101] = 9; // deepest zoom
	const view = new DataView(bytes.buffer);
	view.setUint32(56, 127, true); // tile data: offset and length
	view.setUint32(64, 73, true);
	return bytes;
}

beforeEach(async () => {
	await removeMapPack("eu");
	files.clear();
	server.body = archive();
});

describe("a region's offline map", () => {
	it("is downloaded once, found on the phone afterwards, and gone after the region is removed", async () => {
		expect(await installedMapPack("eu")).toBeNull();
		expect(await downloadMapPack("eu", PACK)).toBe(EU);
		expect(await installedMapPack("eu")).toBe(EU);
		expect(cachedPmtilesInfo(EU)).toMatchObject({ maxZoom: 9 });

		await removeMapPack("eu");
		expect(files.has(EU)).toBe(false);
		expect(cachedPmtilesInfo(EU)).toBeUndefined();
		expect(await installedMapPack("eu")).toBeNull();
	});

	it("is refused when the server sends only part of it, though it starts like a map", async () => {
		server.body = archive().slice(0, 150);
		await expect(downloadMapPack("eu", PACK)).rejects.toThrow("not valid");
		expect(files.size).toBe(0);
	});

	it("is refused when it isn't the file the pack was published with", async () => {
		await expect(downloadMapPack("eu", { ...PACK, mapBytes: 999 })).rejects.toThrow("expected 999");
		expect(files.size).toBe(0);
	});

	it("already on the phone but cut off counts as missing, so it can be downloaded again", async () => {
		files.set(EU, archive().slice(0, 150));
		expect(await installedMapPack("eu")).toBeNull();
		expect(files.has(EU)).toBe(false);
	});

	it("doesn't exist for a region without one", async () => {
		await expect(downloadMapPack("eu", {})).rejects.toThrow("no map");
	});

	it("stops downloading when the region is removed", async () => {
		server.body = null;
		const job = downloadMapPack("eu", PACK);
		const stopped = expect(job).rejects.toThrow("cancelled");
		await vi.waitFor(() => expect(mapDownloading("eu")).toBe(true));
		await removeMapPack("eu");
		await stopped;
		expect(mapDownloading("eu")).toBe(false);
		expect(files.size).toBe(0);
	});

	it("frees the space of the first test maps", async () => {
		files.set(`${DOC}maps/europe.pmtiles`, archive());
		await installedMapPack("eu");
		expect(files.size).toBe(0);
	});
});

it("a map that can't be read has no coverage, and that is not an error", async () => {
	expect(await readPmtilesInfo(EU)).toBeNull();
	files.set(EU, archive());
	expect(await readPmtilesInfo(EU)).toMatchObject({ maxZoom: 9 });
});
