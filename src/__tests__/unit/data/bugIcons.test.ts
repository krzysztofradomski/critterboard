import * as FileSystem from "expo-file-system/legacy";
import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory stand-in for the legacy filesystem API: path → bytes (as a binary string).
const fs = vi.hoisted(() => {
	const files = new Map<string, string>();
	const atlas = "RIFF-lady|RIFF-harl-longer|";
	return {
		files,
		atlas,
		downloads: 0,
		failDownload: false,
		/** Set to keep downloads waiting: call the entries to let them finish. */
		held: null as (() => void)[] | null,
	};
});

vi.mock("expo-file-system/legacy", () => ({
	EncodingType: { Base64: "base64", UTF8: "utf8" },
	getInfoAsync: vi.fn(async (p: string) => ({ exists: fs.files.has(p), size: fs.files.get(p)?.length })),
	makeDirectoryAsync: vi.fn(async () => undefined),
	deleteAsync: vi.fn(async (p: string) => {
		// A path ending in '/' is a folder (deletes its contents); anything else is one file.
		for (const k of Array.from(fs.files.keys()))
			if (k === p || (p.endsWith("/") && k.startsWith(p))) fs.files.delete(k);
	}),
	createDownloadResumable: vi.fn((_url: string, p: string) => {
		let paused = false;
		let release = () => {};
		return {
			downloadAsync: vi.fn(async () => {
				fs.downloads += 1;
				if (fs.failDownload) throw new Error("offline");
				const { held } = fs;
				if (held) {
					await new Promise<void>((resolve) => {
						release = resolve;
						held.push(resolve);
					});
				}
				if (paused) return undefined;
				fs.files.set(p, fs.atlas);
				return { status: 200 };
			}),
			pauseAsync: vi.fn(async () => {
				paused = true;
				release();
			}),
		};
	}),
	moveAsync: vi.fn(async ({ from, to }: { from: string; to: string }) => {
		fs.files.set(to, fs.files.get(from)!);
		fs.files.delete(from);
	}),
	readAsStringAsync: vi.fn(async (p: string, o: { position: number; length: number }) =>
		btoa(fs.files.get(p)!.slice(o.position, o.position + o.length)),
	),
	writeAsStringAsync: vi.fn(async (p: string, data: string, o?: { encoding?: string }) => {
		fs.files.set(p, o?.encoding === "base64" ? atob(data) : data);
	}),
}));

import { bugIconUri, clearBugIcons, ensurePackIcons, type PackIcons, removePackIcons } from "@/data/bugIcons";

const DOC = "file:///docs/";
const DIR = `${DOC}icons/eu-ce/`;
const icons = (version: number): PackIcons => ({
	url: "https://example.com/icons.bin",
	version,
	index: { lady: [0, 10], harl: [10, 17] },
});

describe("ensurePackIcons", () => {
	beforeEach(async () => {
		await removePackIcons(DOC, "eu-ce");
		fs.files.clear();
		fs.downloads = 0;
		fs.failDownload = false;
		fs.held = null;
	});

	it("asks once when the same icons are wanted twice at the same time", async () => {
		fs.failDownload = true;
		const pack = { id: "eu-ce", icons: icons(1) };
		expect(await Promise.all([ensurePackIcons(DOC, pack), ensurePackIcons(DOC, pack)])).toEqual([false, false]);
		expect(fs.downloads).toBe(1);
	});

	it.each([
		["a removed region", () => removePackIcons(DOC, "eu-ce")],
		["a wipe", () => clearBugIcons()],
	])("%s stops the icons under way and those waiting behind them", async (_name, remove) => {
		fs.held = [];
		const first = ensurePackIcons(DOC, { id: "eu-ce", icons: icons(1) });
		const next = ensurePackIcons(DOC, { id: "eu-ce", icons: icons(2) });
		await vi.waitFor(() => expect(fs.held).toHaveLength(1));
		fs.held = null;
		await remove();
		expect(await Promise.all([first, next])).toEqual([false, false]);
		expect(fs.downloads).toBe(1);
		expect(bugIconUri("lady")).toBeUndefined();
		expect([...fs.files.keys()]).toEqual([]);
	});

	it("is done with a failed split only when no icon is being written any more", async () => {
		const read = vi.mocked(FileSystem.readAsStringAsync);
		read.mockRejectedValueOnce(new Error("bad slice"));
		const write = vi.mocked(FileSystem.writeAsStringAsync);
		let written = false;
		write.mockImplementationOnce(async () => {
			await new Promise((resolve) => setTimeout(resolve, 20));
			written = true;
		});
		expect(await ensurePackIcons(DOC, { id: "eu-ce", icons: icons(1) })).toBe(false);
		expect(written).toBe(true);
	});

	it("a region installed again right after its removal gets its icons", async () => {
		fs.held = [];
		const pack = { id: "eu-ce", icons: icons(1) };
		void ensurePackIcons(DOC, pack);
		await vi.waitFor(() => expect(fs.held).toHaveLength(1));
		fs.held = null;
		const removed = removePackIcons(DOC, "eu-ce");
		expect(await ensurePackIcons(DOC, pack)).toBe(true);
		await removed;
		expect(fs.files.has(`${DIR}lady.webp`)).toBe(true);
		expect(bugIconUri("lady")).toBeDefined();
	});

	it("downloads the atlas, splits it into one file per species and registers them", async () => {
		expect(await ensurePackIcons(DOC, { id: "eu-ce", icons: icons(1) })).toBe(true);
		expect(fs.files.get(`${DIR}lady.webp`)).toBe("RIFF-lady|");
		expect(fs.files.get(`${DIR}harl.webp`)).toBe("RIFF-harl-longer|");
		expect(fs.files.has(`${DIR}atlas.bin`)).toBe(false);
		expect(fs.files.has(`${DIR}.v1`)).toBe(true);
		expect(bugIconUri("lady")).toBe(`${DIR}lady.webp`);
		expect(bugIconUri("peac")).toBeUndefined();
	});

	it("reuses icons already on disk for the same version", async () => {
		await ensurePackIcons(DOC, { id: "eu-ce", icons: icons(1) });
		await ensurePackIcons(DOC, { id: "eu-ce", icons: icons(1) });
		expect(fs.downloads).toBe(1);
	});

	it("replaces the folder when the icon version changes", async () => {
		await ensurePackIcons(DOC, { id: "eu-ce", icons: icons(1) });
		await ensurePackIcons(DOC, { id: "eu-ce", icons: icons(2) });
		expect(fs.downloads).toBe(2);
		expect(fs.files.has(`${DIR}.v1`)).toBe(false);
		expect(fs.files.has(`${DIR}.v2`)).toBe(true);
	});

	it("never writes outside its folder: ids from the pack must be plain species ids", async () => {
		const evil = { ...icons(1), index: { lady: [0, 10], "../../models/x": [10, 17] } } as PackIcons;
		expect(await ensurePackIcons(DOC, { id: "eu-ce", icons: evil })).toBe(true);
		expect([...fs.files.keys()].filter((k) => k.endsWith(".webp"))).toEqual([`${DIR}lady.webp`]);
		expect(bugIconUri("../../models/x")).toBeUndefined();
	});

	it("falls back to emoji (nothing registered) when the download fails", async () => {
		fs.failDownload = true;
		expect(await ensurePackIcons(DOC, { id: "eu-ce", icons: icons(1) })).toBe(false);
		expect(bugIconUri("lady")).toBeUndefined();
	});

	it("is a no-op without a filesystem (web) or without icons (older packs)", async () => {
		expect(await ensurePackIcons(null, { id: "eu-ce", icons: icons(1) })).toBe(false);
		expect(await ensurePackIcons(DOC, { id: "eu-ce" })).toBe(false);
		expect(fs.downloads).toBe(0);
	});

	it("removePackIcons unregisters and deletes the folder", async () => {
		await ensurePackIcons(DOC, { id: "eu-ce", icons: icons(1) });
		await removePackIcons(DOC, "eu-ce");
		expect(bugIconUri("lady")).toBeUndefined();
		expect([...fs.files.keys()].some((k) => k.startsWith(DIR))).toBe(false);
	});
});
