import { beforeEach, describe, expect, it, vi } from "vitest";

// regionPacks pulls in the filesystem-backed download path via the legacy
// expo-file-system entrypoint, which the shared setup does not stub.
const modelOnDisk = vi.hoisted(() => ({ exists: false, size: 1, md5: "" }));
vi.mock("expo-file-system/legacy", () => ({
	documentDirectory: "/docs/",
	makeDirectoryAsync: vi.fn().mockResolvedValue(undefined),
	// A finished download's `.part` file is there; the model itself as the test says.
	getInfoAsync: vi.fn(async (p: string) => ({ ...modelOnDisk, exists: p.endsWith(".part") || modelOnDisk.exists })),
	createDownloadResumable: vi.fn(() => ({
		downloadAsync: vi.fn().mockResolvedValue({ status: 200 }),
	})),
	deleteAsync: vi.fn().mockResolvedValue(undefined),
	writeAsStringAsync: vi.fn().mockResolvedValue(undefined),
	moveAsync: vi.fn().mockResolvedValue(undefined),
}));

import {
	isPackOutdated,
	needsModelDownload,
	type RegionPack,
	syncInstalledPacks,
	updatePack,
} from "@/data/regionPacks";
import europe from "../../../../packs/v2/eu-ce.json";

describe("isPackOutdated", () => {
	it("is true when the manifest advertises a newer version", () => {
		expect(isPackOutdated(1, 2)).toBe(true);
	});
	it("is false when versions match", () => {
		expect(isPackOutdated(2, 2)).toBe(false);
	});
	it("is false when the installed pack is newer", () => {
		expect(isPackOutdated(3, 2)).toBe(false);
	});
	it("treats a missing installed version as 0 (needs update)", () => {
		expect(isPackOutdated(undefined, 1)).toBe(true);
	});
	it("is false when the manifest version is missing", () => {
		expect(isPackOutdated(1, undefined)).toBe(false);
	});
});

describe("syncInstalledPacks", () => {
	const pack: RegionPack = {
		id: "eu-ce",
		version: 2,
		modelUrl: "https://example.com/eu-ce.pte",
		modelVersion: 2,
		bugs: [],
		labelMap: { "Apis mellifera": 0 },
	};

	beforeEach(() => {
		vi.restoreAllMocks();
	});

	it("re-downloads and reports a pack whose manifest version is newer", async () => {
		globalThis.fetch = vi
			.fn()
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({ manifest: 1, packs: { "eu-ce": { version: 2, url: "https://example.com/eu-ce.json" } } }),
			})
			.mockResolvedValueOnce({ ok: true, json: async () => pack }) as unknown as typeof fetch;

		const onUpdated = vi.fn();
		await syncInstalledPacks({
			networkOn: true,
			installedIds: ["eu-ce"],
			installedVersions: { "eu-ce": 1 },
			documentDirectory: "/docs/",
			onUpdated,
		});

		expect(onUpdated).toHaveBeenCalledWith({ id: "eu-ce", pack });
	});

	it("downloads only the pack file when just its facts changed", async () => {
		// Real packs: v27 corrected families and kept the model, map and icons.
		const next = { ...(europe as unknown as RegionPack), version: europe.version + 1 }; // JSON types are wider than RegionPack's
		Object.assign(modelOnDisk, { exists: true, size: europe.modelBytes, md5: europe.modelMd5 });
		const fetched = vi.fn((url: string) =>
			Promise.resolve({
				ok: true,
				json: async () => (url === "pack" ? next : { packs: { "eu-ce": { version: next.version, url: "pack" } } }),
			}),
		);
		globalThis.fetch = fetched as unknown as typeof fetch; // only the parts of a Response the app reads
		const { createDownloadResumable } = await import("expo-file-system/legacy");
		await updatePack("/docs/", "eu-ce", "pack");
		vi.mocked(createDownloadResumable).mockClear();
		fetched.mockClear();
		await syncInstalledPacks({
			networkOn: true,
			installedIds: ["eu-ce"],
			installedVersions: { "eu-ce": europe.version },
			documentDirectory: "/docs/",
			onUpdated: vi.fn(),
		});
		await new Promise((done) => setTimeout(done)); // the icons follow in the background
		expect(fetched.mock.calls.map(([url]) => url)).toEqual([expect.stringContaining("manifest.json"), "pack"]);
		expect(createDownloadResumable).not.toHaveBeenCalled();
	});

	it("does nothing when the installed version is already current", async () => {
		globalThis.fetch = vi.fn().mockResolvedValueOnce({
			ok: true,
			json: async () => ({ manifest: 1, packs: { "eu-ce": { version: 2, url: "u" } } }),
		}) as unknown as typeof fetch;

		const onUpdated = vi.fn();
		await syncInstalledPacks({
			networkOn: true,
			installedIds: ["eu-ce"],
			installedVersions: { "eu-ce": 2 },
			documentDirectory: "/docs/",
			onUpdated,
		});

		expect(onUpdated).not.toHaveBeenCalled();
	});

	it("doesn't check for updates while Network is off", async () => {
		const fetchSpy = vi.spyOn(globalThis, "fetch");
		await syncInstalledPacks({
			networkOn: false,
			installedIds: ["eu-ce"],
			installedVersions: { "eu-ce": 1 },
			documentDirectory: "/docs/",
			onUpdated: vi.fn(),
		});
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it("no-ops on web (null documentDirectory) without touching the network", async () => {
		const fetchSpy = vi.fn();
		globalThis.fetch = fetchSpy as unknown as typeof fetch;
		const onUpdated = vi.fn();

		await syncInstalledPacks({
			networkOn: true,
			installedIds: ["eu-ce"],
			installedVersions: {},
			documentDirectory: null,
			onUpdated,
		});

		expect(fetchSpy).not.toHaveBeenCalled();
		expect(onUpdated).not.toHaveBeenCalled();
	});
});

describe("needsModelDownload", () => {
	const pack: RegionPack = {
		id: "eu-ce",
		version: 5,
		modelUrl: "https://example.com/m.pte",
		modelVersion: 4,
		bugs: [],
		labelMap: {},
	};

	it("skips the download when only the pack JSON changed and the model is on disk", async () => {
		modelOnDisk.exists = true;
		expect(await needsModelDownload("/docs/", { ...pack, version: 4 }, pack)).toBe(false);
	});

	it("downloads when the model URL changed", async () => {
		modelOnDisk.exists = true;
		expect(await needsModelDownload("/docs/", { ...pack, modelUrl: "https://example.com/old.pte" }, pack)).toBe(true);
	});

	it("skips the download when the same file only moved to another host", async () => {
		modelOnDisk.exists = true;
		const moved = { ...pack, modelUrl: "https://example.org/m.pte", modelMd5: "a" };
		expect(await needsModelDownload("/docs/", { ...pack, modelMd5: "a" }, moved)).toBe(false);
	});

	it("downloads when the pinned checksum changed (a model replaced at the same URL)", async () => {
		modelOnDisk.exists = true;
		expect(await needsModelDownload("/docs/", { ...pack, modelMd5: "a" }, { ...pack, modelMd5: "b" })).toBe(true);
		expect(await needsModelDownload("/docs/", { ...pack, modelMd5: "a" }, { ...pack, modelMd5: "a" })).toBe(false);
	});

	it("does not re-download just because an older pack had no checksum yet", async () => {
		modelOnDisk.exists = true;
		expect(await needsModelDownload("/docs/", pack, { ...pack, modelMd5: "b" })).toBe(false);
	});

	it("downloads when the model file is missing or there is no previous pack", async () => {
		modelOnDisk.exists = false;
		expect(await needsModelDownload("/docs/", pack, pack)).toBe(true);
		modelOnDisk.exists = true;
		expect(await needsModelDownload("/docs/", null, pack)).toBe(true);
	});
});

describe("updatePack", () => {
	const pack: RegionPack = {
		id: "eu-ce",
		version: 3,
		modelUrl: "https://example.com/v3.pte",
		modelVersion: 3,
		bugs: [],
		labelMap: {},
	};

	it("shares one download between concurrent calls (boot sync + Update button)", async () => {
		const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => pack });
		globalThis.fetch = fetchSpy as unknown as typeof fetch;

		const [a, b] = await Promise.all([
			updatePack("/docs/", "eu-ce", "https://example.com/eu-ce.json"),
			updatePack("/docs/", "eu-ce", "https://example.com/eu-ce.json"),
		]);

		expect(a).toEqual(pack);
		expect(b).toBe(a);
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	it("can run again after a failure", async () => {
		globalThis.fetch = vi.fn().mockResolvedValueOnce({ ok: false }) as unknown as typeof fetch;
		await expect(updatePack("/docs/", "eu-ce", "u")).rejects.toThrow();

		globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => pack }) as unknown as typeof fetch;
		await expect(updatePack("/docs/", "eu-ce", "u")).resolves.toEqual(pack);
	});
});
