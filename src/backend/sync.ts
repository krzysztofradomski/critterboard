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
	const open = catchLog.filter((c) => {
		const key = catchKey(c);
		if (c.source === "manual" || done.has(key)) return false;
		done.add(key); // an imported log can list a catch twice
		return true;
	});
	if (online.since === null) return { due: [], older: open };
	const isOlder = (c: CatchEvent) => c.at < (online.since as number);
	return {
		due: open.filter((c) => online.backfill || !isOlder(c)),
		older: online.backfill ? [] : open.filter(isOlder),
	};
}

/** Uploads on their way. One may still carry coordinates the player has removed since it was sent. */
const uploading = new Set<Promise<void>>();
/** The account is being deleted: a catch sent now would arrive after that and stay behind. */
let deleting = false;

/** Every catch goes up through here, so a cleanup can wait for what was sent before it. */
async function upload(send: () => Promise<void>): Promise<void> {
	if (deleting) throw new Error("the online account is being deleted");
	const { online, setOnline } = useAppStore.getState();
	// Noted before sending: if the answer gets lost, the catch may be on the server all the same.
	if (!online.hasData) setOnline({ hasData: true });
	const request = send();
	uploading.add(request);
	try {
		await request;
	} finally {
		uploading.delete(request);
	}
}

const uploadsDone = () => Promise.allSettled(uploading);

/** Publish a new catch right away. Throws when that fails: it stays pending for `syncCatches`. */
export async function publishCatch({ lat, lng, ...catchOnly }: PublishCatchInput): Promise<void> {
	const located = lat !== undefined && lng !== undefined && !useAppStore.getState().online.clearLocationsOwed;
	await upload(() => backend.publishCatch(located ? { ...catchOnly, lat, lng } : catchOnly));
	useAppStore.getState().markUploaded([`${catchOnly.bugId}:${catchOnly.at}`]);
}

function toInput(c: CatchEvent, { profile, online }: ReturnType<typeof useAppStore.getState>): PublishCatchInput {
	const base: PublishCatchInput = { bugId: c.id, at: c.at };
	// A library photo's place stays here: the server would show it with the day it was added.
	const shareLocation = profile.locationShareOn && !online.clearLocationsOwed && c.takenAt === undefined;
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
		store.setSyncStatus({ phase: "syncing", done: 0, total: due.length });
		let done = 0;
		try {
			for (let i = 0; i < due.length; i += BATCH) {
				// As the catches are now: a pin may have been removed, or sharing switched off, since the last batch.
				const state = useAppStore.getState();
				const keys = new Set(due.slice(i, i + BATCH).map(catchKey));
				const chunk = state.profile.networkOn ? pendingCatches(state).due.filter((c) => keys.has(catchKey(c))) : [];
				if (chunk.length > 0) {
					await upload(() => backend.publishCatches(chunk.map((c) => toInput(c, state))));
					useAppStore.getState().markUploaded(chunk.map(catchKey));
				}
				done += keys.size;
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
 * Tell the server this user is hidden (used when Network goes off while the profile stays online).
 * It is owed until it worked: `settleOwedCleanups` retries it.
 */
export async function hideOnlineProfile(): Promise<boolean> {
	const { profile, setOnline } = useAppStore.getState();
	setOnline({ hideOwed: true });
	try {
		await backend.syncProfile({ displayName: profile.name, leaderboardVisible: false, country: "private" });
		setOnline({ hideOwed: false });
		return true;
	} catch {
		return false; // stays owed
	}
}

/** Remove stored catch coordinates from the server; owed on failure, like `hideOnlineProfile`. */
export async function clearOnlineLocations(): Promise<boolean> {
	useAppStore.getState().setOnline({ clearLocationsOwed: true }); // uploads leave coordinates out from here on
	await uploadsDone();
	try {
		await backend.clearLocations();
		useAppStore.getState().setOnline({ clearLocationsOwed: false });
		return true;
	} catch {
		return false; // stays owed
	}
}

/** After "Remove pin" (`removeMapPin`): take that catch's coordinates off the server too; owed until it worked. */
export async function clearOnlinePin(c: Pick<CatchEvent, "id" | "at">): Promise<void> {
	const { online, setOnline } = useAppStore.getState();
	if (!online.hasData) return;
	const key = catchKey(c);
	const others = () => useAppStore.getState().online.pinsOwed.filter((k) => k !== key);
	setOnline({ pinsOwed: [...others(), key] });
	await uploadsDone();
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
 * ponytail: while a location clear is owed, catches go up without coordinates, also when sharing
 * was switched back on meanwhile. It errs toward deleting; track a cut-off time if that ever bites.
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
	deleting = true;
	try {
		await uploadsDone();
		await backend.deleteAccount();
		useAppStore.setState({ ...newBackendIdentity(), online: EMPTY_ONLINE }); // nothing is owed for an account that no longer exists
		resetBackendSession();
	} catch {
		return false;
	} finally {
		deleting = false;
	}
	const s = useAppStore.getState();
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
