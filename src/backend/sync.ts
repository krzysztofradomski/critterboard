import * as FileSystem from "expo-file-system/legacy";
import { backend } from "@/backend";
import { resetBackendSession } from "@/backend/cloudflare";
import { clearQueue, forgetShared } from "@/backend/trainingQueue";
import type { PublishCatchInput } from "@/backend/types";
import type { CatchEvent } from "@/lib/streak";
import { EMPTY_ONLINE, lostOnlineAccount, newBackendIdentity, storeLoaded, useAppStore } from "@/store/useAppStore";

/**
 * Local -> server sync for catches, plus the two ways back out (hide, delete).
 *
 * The phone's catch log is the source of truth. A catch is "on the server" once its key
 * (`bugId:at`) is in `online.uploaded`; everything else is pending and gets uploaded in
 * batches. Uploads are idempotent server-side, so a retry after a half-finished run is safe.
 */

const BATCH = 50;

export const catchKey = (c: Pick<CatchEvent, "id" | "at">) => `${c.id}:${c.at}`;

/** What would be uploaded now, and what is waiting for the user's say-so. */
export function pendingCatches(state: ReturnType<typeof useAppStore.getState>): {
	due: CatchEvent[];
	older: CatchEvent[];
} {
	const { catchLog, online } = state;
	const done = new Set(online.uploaded);
	// Self-named species never go online: no leaderboard XP, no feed, no shared sighting.
	const open = catchLog.filter((c) => c.source !== "manual" && !done.has(catchKey(c)));
	if (online.since === null) return { due: [], older: open };
	const isOlder = (c: CatchEvent) => c.at < (online.since as number);
	return {
		due: open.filter((c) => online.backfill || !isOlder(c)),
		older: online.backfill ? [] : open.filter(isOlder),
	};
}

function toInput(c: CatchEvent, shareLocation: boolean): PublishCatchInput {
	const base: PublishCatchInput = { bugId: c.id, at: c.at };
	if (shareLocation && c.lat !== undefined && c.lng !== undefined) {
		return { ...base, lat: c.lat, lng: c.lng };
	}
	return base;
}

let running: Promise<void> | null = null;

/** Upload every due catch, reporting progress in the store. Never throws; failures show up as `phase: 'error'`. */
export function syncCatches(): Promise<void> {
	if (running) return running;
	running = (async () => {
		const store = useAppStore.getState();
		if (!store.profile.networkOn) return;
		const { due } = pendingCatches(store);
		if (due.length === 0) {
			store.setSyncStatus({ phase: "idle", done: 0, total: 0 });
			return;
		}
		const share = store.profile.locationShareOn;
		store.setSyncStatus({ phase: "syncing", done: 0, total: due.length });
		let done = 0;
		try {
			for (let i = 0; i < due.length; i += BATCH) {
				const chunk = due.slice(i, i + BATCH);
				await backend.publishCatches(chunk.map((c) => toInput(c, share)));
				useAppStore.getState().markUploaded(chunk.map(catchKey));
				done += chunk.length;
				useAppStore.getState().setSyncStatus({ phase: "syncing", done, total: due.length });
			}
			useAppStore.getState().setSyncStatus({ phase: "idle", done: 0, total: 0 });
		} catch {
			useAppStore.getState().setSyncStatus({ phase: "error", done, total: due.length });
		}
	})().finally(() => {
		running = null;
	});
	return running;
}

/**
 * Tell the server this user is hidden (used before Network goes off while the profile stays online).
 * A failure isn't dropped: it stays owed and `settleOwedCleanups` retries it.
 */
export async function hideOnlineProfile(): Promise<boolean> {
	const { profile } = useAppStore.getState();
	try {
		await backend.syncProfile({ displayName: profile.name, leaderboardVisible: false, country: "private" });
		useAppStore.getState().setOnline({ hideOwed: false });
		return true;
	} catch {
		useAppStore.getState().setOnline({ hideOwed: true });
		return false;
	}
}

/** Remove stored catch coordinates from the server; owed on failure, like `hideOnlineProfile`. */
export async function clearOnlineLocations(): Promise<boolean> {
	try {
		await backend.clearLocations();
		useAppStore.getState().setOnline({ clearLocationsOwed: false });
		return true;
	} catch {
		useAppStore.getState().setOnline({ clearLocationsOwed: true });
		return false;
	}
}

/** After "Remove pin": take that catch's coordinates off the server too; owed until it worked. */
export async function clearOnlinePin(c: Pick<CatchEvent, "id" | "at">): Promise<void> {
	const { online, setOnline } = useAppStore.getState();
	if (!online.hasData) return;
	const key = catchKey(c);
	const others = () => useAppStore.getState().online.pinsOwed.filter((k) => k !== key);
	setOnline({ pinsOwed: [...others(), key] });
	try {
		await backend.clearLocation(c.id, c.at);
		setOnline({ pinsOwed: others() });
	} catch {
		// Stays owed.
	}
}

/**
 * Retry the privacy cleanups that failed earlier (offline at the time). The user asked for them,
 * so they run at launch even with Network off: they only ever remove data. An owed hide is moot
 * once Network is back on, because the profile sync then sends the real settings.
 *
 * ponytail: an owed location clear also removes coordinates uploaded after sharing was switched
 * back on before it ran. It errs toward deleting; track a cut-off time if that ever bites.
 */
export async function settleOwedCleanups(): Promise<void> {
	await storeLoaded(); // called at launch: before that, nothing looks owed
	const { online, profile } = useAppStore.getState();
	if (online.hideOwed && !profile.networkOn) await hideOnlineProfile();
	if (online.clearLocationsOwed) await clearOnlineLocations();
	for (const key of online.pinsOwed) {
		const cut = key.lastIndexOf(":");
		await clearOnlinePin({ id: key.slice(0, cut), at: Number(key.slice(cut + 1)) });
	}
}

/**
 * Delete everything stored online for this user, then reset the local bookkeeping so a later
 * opt-in starts clean. Resolves false (and changes nothing) if the server couldn't be reached.
 *
 * The deleted id was public (leaderboards, friend lists) and is now free on the server, so
 * anyone could register it with their own secret and lock this phone out. A later opt-in
 * therefore starts under a fresh identity.
 */
export async function deleteOnlineData(): Promise<boolean> {
	try {
		await backend.deleteAccount();
	} catch {
		return false;
	}
	useAppStore.setState(newBackendIdentity());
	resetBackendSession();
	const s = useAppStore.getState();
	s.setOnline(EMPTY_ONLINE); // nothing is owed for an account that no longer exists
	// Photos waiting to be shared would go up under the new identity: drop them, and sharing
	// stays off until the player turns it on again.
	s.setProfile({ trainingShareOn: false });
	await clearQueue((u) => FileSystem.deleteAsync(u, { idempotent: true })).catch(() => undefined);
	await forgetShared(); // the account's photos went with it
	s.setSyncStatus({ phase: "idle", done: 0, total: 0 });
	return true;
}

/**
 * Wipe everything: the online data first, because once the identity is rotated there is no way to
 * reach it again. "offline" means nothing was wiped; "wiped-online-unknown" that an earlier account
 * may still be on the server, because its key was lost with saved data that couldn't be loaded.
 */
export async function wipeEverything(): Promise<"wiped" | "offline" | "wiped-online-unknown"> {
	const { online, wipeAll } = useAppStore.getState();
	if (online.hasData && !(await deleteOnlineData())) return "offline";
	const lost = await lostOnlineAccount();
	await wipeAll();
	return lost ? "wiped-online-unknown" : "wiped";
}
