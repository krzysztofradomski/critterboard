import { beforeEach, describe, expect, it, vi } from "vitest";

/** The phone's files, as full paths. Deleting a folder deletes what is under it, as on a device. */
const { files, DOC } = vi.hoisted(() => ({ files: new Set<string>(), DOC: "file:///app/Documents/" }));

vi.mock("expo-file-system/legacy", () => ({
	documentDirectory: DOC,
	getInfoAsync: async (uri: string) => ({ exists: files.has(uri), size: 1000 }),
	deleteAsync: async (uri: string) => {
		for (const f of files) if (f === uri || (uri.endsWith("/") && f.startsWith(uri))) files.delete(f);
	},
	readDirectoryAsync: async (dir: string) => {
		const names = [...files].filter((f) => f.startsWith(dir)).map((f) => f.slice(dir.length));
		if (names.length === 0) throw new Error("no such folder");
		return names;
	},
}));

vi.mock("zustand/middleware", async (importOriginal) => {
	const mod = await importOriginal<typeof import("zustand/middleware")>();
	return { ...mod, persist: (fn: unknown) => fn };
});

import { sweepPhotos } from "@/lib/photos";
import { useAppStore } from "@/store/useAppStore";

const photo = (name: string) => `${DOC}photos/${name}`;

beforeEach(() => {
	files.clear();
	useAppStore.setState({ dex: new Set(), catchLog: [], activityLog: [] });
});

describe("removing photos", () => {
	it("Clear scan cache deletes the files and reports them", async () => {
		files.add(photo("1-a.jpg"));
		files.add(photo("2-b.jpg"));
		useAppStore.setState({
			catchLog: [
				{ id: "hcat", at: 1, photoUri: photo("1-a.jpg") },
				{ id: "lady", at: 2, photoUri: photo("2-b.jpg") },
			],
		});
		expect(await useAppStore.getState().clearScanCache()).toEqual({ deleted: 2, bytes: 2000 });
		expect([...files]).toEqual([]);
	});

	it("Remove from Dex deletes that species' photos only", async () => {
		files.add(photo("1-a.jpg"));
		files.add(photo("2-b.jpg"));
		useAppStore.setState({
			dex: new Set(["hcat", "lady"]),
			catchLog: [
				{ id: "hcat", at: 1, photoUri: photo("1-a.jpg") },
				{ id: "lady", at: 2, photoUri: photo("2-b.jpg") },
			],
		});
		await useAppStore.getState().removeFromDex("hcat");
		expect([...files]).toEqual([photo("2-b.jpg")]);
	});

	it("Wipe everything deletes photos, models, maps, packs and icons", async () => {
		const cached = "file:///app/Caches/Camera/x.jpg"; // copying it into documents had failed
		for (const f of [
			photo("1-a.jpg"),
			photo("0-left-over.jpg"),
			cached,
			`${DOC}models/packs/eu-ce.pte`,
			`${DOC}maps/eu-ce.pmtiles`,
			`${DOC}packs/eu-ce.json`,
			`${DOC}icons/eu-ce/hcat.webp`,
		])
			files.add(f);
		useAppStore.setState({
			catchLog: [
				{ id: "hcat", at: 1, photoUri: photo("1-a.jpg") },
				{ id: "lady", at: 2, photoUri: cached },
			],
		});
		await useAppStore.getState().wipeAll();
		expect([...files]).toEqual([]);
	});
});

describe("sweepPhotos", () => {
	it("deletes photos nothing refers to, keeping referenced ones and those kept since launch", async () => {
		for (const n of ["100-gone.jpg", "200-my bug.jpg", "900-new.jpg", "other.txt"]) files.add(photo(n));
		// Saved under an older app container, with the space encoded: still the same file.
		await sweepPhotos(["file:///old/Documents/photos/200-my%20bug.jpg"], 500);
		expect([...files].sort()).toEqual([photo("200-my bug.jpg"), photo("900-new.jpg"), photo("other.txt")]);
	});

	it("does nothing when there is no photos folder", async () => {
		await expect(sweepPhotos([], 500)).resolves.toBeUndefined();
	});
});
