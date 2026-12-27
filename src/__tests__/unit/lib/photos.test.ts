import * as FileSystem from "expo-file-system/legacy";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { DOC, files } = vi.hoisted(() => ({ DOC: "file:///app/Documents/", files: new Set<string>() }));
vi.mock("expo-file-system/legacy", () => ({
	documentDirectory: DOC,
	makeDirectoryAsync: vi.fn(async () => undefined),
	copyAsync: async ({ to }: { to: string }) => void files.add(to),
	readDirectoryAsync: async (dir: string) => {
		const names = [...files].filter((f) => f.startsWith(dir)).map((f) => decodeURIComponent(f.slice(dir.length)));
		if (names.length === 0) throw new Error("no such folder");
		return names;
	},
	deleteAsync: async (path: string) => {
		for (const f of files) if (f === path || (path.endsWith("/") && f.startsWith(path))) files.delete(f);
	},
}));

import { deleteAllPhotos, hasPhotos, keepPhoto, photoFileUri, sweepPhotos } from "@/lib/photos";

beforeEach(() => files.clear());

describe("keeping a catch's photo", () => {
	const CACHED = "file:///app/Library/Caches/Camera/x.jpg";

	it("copies it out of the cache, which the phone may empty, into documents", async () => {
		const kept = await keepPhoto(CACHED);
		expect(kept).toMatch(/^file:\/\/\/app\/Documents\/photos\/\d+-x\.jpg$/);
		expect([...files]).toEqual([kept]);
	});

	it("leaves a photo that is already kept where it is", async () => {
		expect(await keepPhoto(`${DOC}photos/1-x.jpg`)).toBe(`${DOC}photos/1-x.jpg`);
		expect(files.size).toBe(0);
	});

	it("uses the original when it can't be copied (a full disk): the catch still has its photo today", async () => {
		vi.mocked(FileSystem.makeDirectoryAsync).mockRejectedValueOnce(new Error("disk full"));
		expect(await keepPhoto(CACHED)).toBe(CACHED);
	});
});

describe("deleting photos", () => {
	it("a wipe deletes them all", async () => {
		expect(await hasPhotos()).toBe(false);
		files.add(`${DOC}photos/1-a.jpg`);
		expect(await hasPhotos()).toBe(true);
		await deleteAllPhotos();
		expect(await hasPhotos()).toBe(false);
	});

	it("the launch cleanup deletes only old photos that no catch uses", async () => {
		const [used, unused, justTaken, notOurs] = ["100-a%20b.jpg", "200-b.jpg", "900-c.jpg", "note.txt"].map(
			(name) => `${DOC}photos/${name}`,
		) as [string, string, string, string];
		for (const f of [used, unused, justTaken, notOurs]) files.add(f);
		await sweepPhotos([used], 500);
		expect([...files]).toEqual([used, justTaken, notOurs]);
	});
});

describe("photoFileUri", () => {
	const doc = "file:///var/mobile/Containers/Data/Application/NEW-UUID/Documents/";

	it("re-roots a kept photo saved under an older app container", () => {
		const old = "file:///var/mobile/Containers/Data/Application/OLD-UUID/Documents/photos/171-a.jpg";
		expect(photoFileUri(old, doc)).toBe(`${doc}photos/171-a.jpg`);
	});

	it("leaves cache photos, current paths and platforms without documents alone", () => {
		const cache = "file:///var/mobile/Containers/Data/Application/OLD-UUID/Library/Caches/Camera/x.jpg";
		expect(photoFileUri(cache, doc)).toBe(cache);
		expect(photoFileUri(`${doc}photos/1-b.jpg`, doc)).toBe(`${doc}photos/1-b.jpg`);
		expect(photoFileUri("blob:abc", null)).toBe("blob:abc");
	});

	it("works with the Android files/ folder", () => {
		const adoc = "file:///data/user/0/app.critterboard/files/";
		expect(photoFileUri("file:///data/user/0/other/files/photos/9-c.jpg", adoc)).toBe(`${adoc}photos/9-c.jpg`);
	});
});
