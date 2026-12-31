import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";

import type { PackPlaces } from "@/ai/place";
import { clearBugIcons, ensurePackIcons, type PackIcons } from "@/data/bugIcons";
import { type Bug, mergeBugs } from "@/data/bugs";
import { cancelDownloads, downloadFile } from "@/lib/download";
import type { UpdateManifest } from "@/lib/updates";
import { downloadMapPack, resolveMapUrl } from "@/map/mapPack";

export type RegionPack = {
	id: string;
	version: number;
	/** GitHub release asset URL for the .pte model file. */
	modelUrl: string;
	modelVersion: number;
	/** Pinned size and MD5 of the model (tools/packs/pin_checksums.py); checked after download. */
	modelBytes?: number;
	modelMd5?: string;
	bugs: Bug[];
	/** scientific name → class index, matching the model's output layer. */
	labelMap: Record<string, number>;
	/** Which classes are likely where; absent in packs from before nh-3k-v1. */
	places?: PackPlaces;
	/** Photo-based species icons (pack v5+); see bugIcons.ts. */
	icons?: PackIcons;
	/** Offline map (PMTiles) for this region, downloaded with the pack. Absent until hosted. */
	mapUrl?: string;
	mapVersion?: number;
	mapBytes?: number;
	mapMd5?: string;
};

/** packs/manifest.json: pack versions, plus the chat model entry (see src/lib/updates.ts). */
export type PackManifest = UpdateManifest;

// v2: packs whose model has a "No animal" class and a table of what is likely where. App builds before 1.7 can't
// read those, and update their packs from packs/manifest.json by themselves, so that one stays as it is.
const PACK_MANIFEST_URL =
	"https://raw.githubusercontent.com/krzysztofradomski/critterboard/main/packs/v2/manifest.json";

const STORAGE_PREFIX = "critterboard:regionpack:";

// In-memory registry, populated by hydrateInstalledPacks() at boot.
const _packs = new Map<string, RegionPack>();

export function getPackData(id: string): RegionPack | null {
	return _packs.get(id) ?? null;
}

export function getModelPath(documentDirectory: string, regionId: string): string {
	return `${documentDirectory}models/packs/${regionId}.pte`;
}

// A pack's JSON (~0.7 MB for eu-ce, all species and names) lives in a file. It used to be one
// AsyncStorage value, which Android can't read back past ~2 MB; that copy is moved on first read.
// Platforms without a document directory (web) keep using AsyncStorage.
function packFile(id: string): string | null {
	const dir = FileSystem.documentDirectory;
	return dir ? `${dir}packs/${id}.json` : null;
}

async function readCached(id: string): Promise<RegionPack | null> {
	try {
		const file = packFile(id);
		if (file && (await FileSystem.getInfoAsync(file)).exists) {
			return JSON.parse(await FileSystem.readAsStringAsync(file)) as RegionPack;
		}
		const raw = await AsyncStorage.getItem(STORAGE_PREFIX + id);
		if (!raw) return null;
		const pack = JSON.parse(raw) as RegionPack;
		if (file) {
			await writePackFile(file, raw);
			await AsyncStorage.removeItem(STORAGE_PREFIX + id);
		}
		return pack;
	} catch {
		return null;
	}
}

async function writePackFile(file: string, json: string): Promise<void> {
	await FileSystem.makeDirectoryAsync(file.slice(0, file.lastIndexOf("/") + 1), { intermediates: true });
	// Write aside and move, so a crash mid-write never leaves half a pack where a whole one was.
	await FileSystem.writeAsStringAsync(`${file}.part`, json);
	await FileSystem.deleteAsync(file, { idempotent: true });
	await FileSystem.moveAsync({ from: `${file}.part`, to: file });
}

async function cachePackData(pack: RegionPack): Promise<void> {
	try {
		const json = JSON.stringify(pack);
		const file = packFile(pack.id);
		if (file) await writePackFile(file, json);
		else await AsyncStorage.setItem(STORAGE_PREFIX + pack.id, json);
		_packs.set(pack.id, pack);
		mergeBugs(pack.bugs);
	} catch {
		// non-fatal — the pack stays in-memory even if storage write fails
	}
}

/** How often a region was removed, and everything wiped: work started before that must not carry on. */
const removals = new Map<string, number>();
let wipes = 0;
const timesRemoved = (id: string) => wipes + (removals.get(id) ?? 0);

/** Call before the first wait; the returned check throws once the region has been removed since. */
function removalCheck(id: string): () => void {
	const before = timesRemoved(id);
	return () => {
		if (timesRemoved(id) !== before) throw new Error(`region removed or wiped meanwhile: ${id}`);
	};
}

/** Remove a region's pack JSON and model, and stop an install or update of it that is under way. */
export async function removeCachedPack(id: string): Promise<void> {
	removals.set(id, (removals.get(id) ?? 0) + 1);
	_packs.delete(id);
	const dir = FileSystem.documentDirectory;
	const file = packFile(id);
	try {
		if (dir) {
			await cancelDownloads(getModelPath(dir, id));
			await FileSystem.deleteAsync(getModelPath(dir, id), { idempotent: true }).catch(() => undefined);
		}
		if (file) await FileSystem.deleteAsync(file, { idempotent: true });
		await AsyncStorage.removeItem(STORAGE_PREFIX + id);
	} catch {
		// non-fatal
	}
}

/** Delete everything downloaded for any region: models, maps, pack JSON and icons (Wipe everything). */
export async function removeAllPacks(): Promise<void> {
	wipes += 1;
	const ids = [..._packs.keys()];
	_packs.clear();
	await clearBugIcons();
	const dir = FileSystem.documentDirectory;
	for (const folder of dir ? ["models/", "maps/", "packs/", "icons/"] : []) {
		await cancelDownloads(dir + folder);
		await FileSystem.deleteAsync(dir + folder, { idempotent: true }).catch(() => undefined);
	}
	for (const id of ids) await AsyncStorage.removeItem(STORAGE_PREFIX + id).catch(() => undefined);
}

/**
 * Called at app boot with the persisted list of installed region IDs.
 * Reads each pack's JSON from AsyncStorage and merges its species into
 * the in-memory bug registry so findBug() covers all installed regions.
 * Icons are registered in the background; missing ones are fetched only with `networkOn`.
 */
export async function hydrateInstalledPacks(
	installedIds: string[],
	documentDirectory: string | null = null,
	networkOn = false,
): Promise<void> {
	await Promise.all(
		installedIds.map(async (id) => {
			const before = timesRemoved(id);
			const pack = await readCached(id);
			if (!pack || timesRemoved(id) !== before) return;
			_packs.set(id, pack);
			mergeBugs(pack.bugs);
			void ensurePackIcons(documentDirectory, pack, networkOn);
		}),
	);
}

// ── Update / refresh ─────────────────────────────────────────────────────────

/** Fetch the top-level pack manifest. Returns null on any network/parse error. */
export async function fetchPackManifest(): Promise<PackManifest | null> {
	try {
		const res = await fetch(PACK_MANIFEST_URL);
		if (!res.ok) return null;
		return (await res.json()) as PackManifest;
	} catch {
		return null;
	}
}

/** Fetch a single pack's JSON (bugs + labelMap + modelUrl). */
async function fetchPack(url: string): Promise<RegionPack | null> {
	try {
		const res = await fetch(url);
		if (!res.ok) return null;
		return (await res.json()) as RegionPack;
	} catch {
		return null;
	}
}

/**
 * Download a pack's .pte model to its on-disk path, reporting 0–100 progress. Checked
 * against the pinned size/MD5 and swapped in only when complete, so a failed update never
 * replaces a working model.
 */
export async function downloadPackModel(
	documentDirectory: string,
	pack: RegionPack,
	onProgress?: (pct: number) => void,
): Promise<void> {
	await FileSystem.makeDirectoryAsync(`${documentDirectory}models/packs/`, {
		intermediates: true,
	});
	await downloadFile(pack.modelUrl, getModelPath(documentDirectory, pack.id), {
		expect: { bytes: pack.modelBytes, md5: pack.modelMd5 },
		onProgress,
	});
}

/**
 * Does an updated pack need its model downloaded again? Only when the model
 * URL or its pinned checksum changed, or the file is missing (a pack update
 * may only add icons or names, and the model is ~24 MB).
 */
export async function needsModelDownload(
	documentDirectory: string,
	previous: RegionPack | null,
	next: RegionPack,
): Promise<boolean> {
	if (previous?.modelUrl !== next.modelUrl) return true;
	// Same URL, new file (a model replaced in place). Packs pinned before checksums existed have none to compare.
	if (previous.modelMd5 !== undefined && previous.modelMd5 !== next.modelMd5) return true;
	try {
		const info = await FileSystem.getInfoAsync(getModelPath(documentDirectory, next.id));
		return !info.exists;
	} catch {
		return true;
	}
}

/** Pure decision: is the installed pack older than what the manifest advertises? */
export function isPackOutdated(installedVersion: number | undefined, manifestVersion: number | undefined): boolean {
	if (typeof manifestVersion !== "number") return false;
	return (installedVersion ?? 0) < manifestVersion;
}

export type PackUpdate = { id: string; pack: RegionPack };

const updating = new Map<string, Promise<RegionPack>>();

/**
 * Fetch one pack from its URL (an install or a refresh): pack JSON and the model
 * (only if it changed). Its icons follow in the background. The new model is swapped in only once complete, so a
 * failed update leaves the old one working. Concurrent calls for the same pack
 * (boot sync + the Update button) share one download.
 */
export function updatePack(
	documentDirectory: string,
	id: string,
	url: string,
	onProgress?: (pct: number) => void,
): Promise<RegionPack> {
	const running = updating.get(id);
	if (running) return running;
	const checkRemoved = removalCheck(id);
	const job = (async () => {
		const pack = await fetchPack(url);
		if (!pack) throw new Error(`pack fetch failed: ${id}`);
		const download = await needsModelDownload(documentDirectory, getPackData(id), pack);
		checkRemoved();
		if (download) await downloadPackModel(documentDirectory, pack, onProgress);
		try {
			checkRemoved();
			await cachePackData(pack); // overwrite cached JSON + merge bugs
			checkRemoved();
		} catch (e) {
			// Written after the removal had deleted the files.
			await removeCachedPack(id);
			throw e;
		}
		void ensurePackIcons(documentDirectory, pack);
		return pack;
	})().finally(() => updating.delete(id));
	updating.set(id, job);
	return job;
}

// ── Install ──────────────────────────────────────────────────────────────────

type InstallResult = { mapFailed: boolean };

const installing = new Map<string, Promise<InstallResult>>();
let _progress: Readonly<Record<string, number>> = {};
const _progressListeners = new Set<() => void>();

function setInstallProgress(id: string, pct: number | null): void {
	const { [id]: _old, ...rest } = _progress;
	_progress = pct === null ? rest : { ...rest, [id]: pct };
	for (const l of _progressListeners) l();
}

/** Installs under way: region id → percent. A new object on every change. */
export function installProgress(): Readonly<Record<string, number>> {
	return _progress;
}

export function subscribeInstalls(listener: () => void): () => void {
	_progressListeners.add(listener);
	return () => {
		_progressListeners.delete(listener);
	};
}

/**
 * Install a region: pack and model, then icons, then the offline map. It doesn't belong to a
 * screen, so leaving Brains doesn't stop it. `onInstalled` runs as soon as the model is ready
 * (scanning works from there); what the app is closed in the middle of after that isn't lost:
 * icons are fetched at the next launch with Network on, and the Map tab offers the map again.
 */
export function installPack(
	region: { id: string; size: number; mapSize: number },
	onInstalled: (pack: RegionPack) => void,
): Promise<InstallResult> {
	const { id } = region;
	const current = installing.get(id);
	if (current) return current;
	const checkRemoved = removalCheck(id);
	const job = (async () => {
		const dir = FileSystem.documentDirectory;
		if (!dir) throw new Error("no documentDirectory");
		const entry = (await fetchPackManifest())?.packs[id];
		checkRemoved();
		if (!entry) throw new Error(`no pack entry for ${id}`);
		// One progress bar for the whole install: the model's share, then the map's.
		const modelShare = (region.size - region.mapSize) / region.size;
		const pack = await updatePack(dir, id, entry.url, (pct) => setInstallProgress(id, Math.floor(pct * modelShare)));
		checkRemoved();
		onInstalled(pack);
		await ensurePackIcons(dir, pack);
		// No map to fetch, or the region was removed again meanwhile.
		if (!resolveMapUrl(pack) || !getPackData(id)) return { mapFailed: false };
		try {
			await downloadMapPack(id, pack, (pct) =>
				setInstallProgress(id, Math.floor(modelShare * 100 + pct * (1 - modelShare))),
			);
			return { mapFailed: false };
		} catch {
			return { mapFailed: true };
		}
	})().finally(() => {
		installing.delete(id);
		setInstallProgress(id, null);
	});
	installing.set(id, job);
	setInstallProgress(id, 0);
	return job;
}

/**
 * Best-effort boot-time refresh. For each installed region whose manifest
 * version is newer than the installed one, re-download the pack JSON, the
 * model (only if it changed) and the icons, and report it via onUpdated so the store can bump the version and reapply
 * the (possibly reordered) labelMap. No-ops on web / when the filesystem is
 * unavailable. Failures are swallowed per-pack so the stale-but-working pack
 * stays in place.
 */
export async function syncInstalledPacks(opts: {
	/** Waited for first (reading the packs at launch); regions removed meanwhile are not refreshed. */
	ready?: Promise<void>;
	/** The player's Network switch: off means the app doesn't go online by itself. */
	networkOn: boolean;
	installedIds: string[];
	installedVersions: Record<string, number>;
	documentDirectory: string | null;
	onUpdated: (update: PackUpdate) => void;
}): Promise<void> {
	const { installedIds, installedVersions, documentDirectory, onUpdated } = opts;
	if (!opts.networkOn || installedIds.length === 0 || !documentDirectory) return;

	const checks = new Map(installedIds.map((id) => [id, removalCheck(id)]));
	await opts.ready;
	const manifest = await fetchPackManifest();
	if (!manifest) return;

	for (const id of installedIds) {
		const entry = manifest.packs[id];
		if (!entry || !isPackOutdated(installedVersions[id], entry.version)) continue;
		try {
			checks.get(id)?.();
			const pack = await updatePack(documentDirectory, id, entry.url);
			checks.get(id)?.();
			onUpdated({ id, pack });
		} catch {
			// best-effort: leave the existing installed version untouched
		}
	}
}
