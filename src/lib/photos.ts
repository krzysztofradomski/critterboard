import * as FileSystem from "expo-file-system/legacy";

/**
 * Catch photos. The camera and the photo picker write to the cache folder, which the OS may
 * empty at any time, so a caught bug's photo is copied into documents when it is caught.
 */
const PHOTO_DIR = "photos/";

/** Copy a photo into documents/photos/. Returns the kept URI, or the original if copying fails. */
export async function keepPhoto(uri: string): Promise<string> {
	const doc = FileSystem.documentDirectory;
	if (!doc || uri.startsWith(doc)) return uri;
	try {
		await FileSystem.makeDirectoryAsync(doc + PHOTO_DIR, { intermediates: true });
		const to = `${doc}${PHOTO_DIR}${Date.now()}-${uri.split("/").pop() || "photo.jpg"}`;
		await FileSystem.copyAsync({ from: uri, to });
		return to;
	} catch {
		return uri;
	}
}

/**
 * Where a stored photo URI is today. iOS can move the app's container (update, reinstall), which
 * breaks absolute paths saved earlier, so a kept photo is re-rooted onto today's documents folder.
 */
export function photoFileUri(uri: string, doc: string | null = FileSystem.documentDirectory): string {
	if (!doc) return uri;
	// ".../Documents/" on iOS, ".../files/" on Android: the folder name before photos/.
	const marker = `/${doc.split("/").filter(Boolean).pop()}/${PHOTO_DIR}`;
	const at = uri.indexOf(marker);
	return at < 0 ? uri : doc + PHOTO_DIR + uri.slice(at + marker.length);
}

/** Delete every kept photo (Wipe everything). */
export async function deleteAllPhotos(): Promise<void> {
	const doc = FileSystem.documentDirectory;
	if (doc) await FileSystem.deleteAsync(doc + PHOTO_DIR, { idempotent: true }).catch(() => undefined);
}

/** Is there any kept photo on this phone? */
export async function hasPhotos(): Promise<boolean> {
	const doc = FileSystem.documentDirectory;
	if (!doc) return false;
	return (await FileSystem.readDirectoryAsync(doc + PHOTO_DIR).catch(() => [])).length > 0;
}

/** The time a kept photo's name starts with (see `keepPhoto`); NaN for any other file. */
const keptAt = (uriOrName: string): number => Number.parseInt(uriOrName.split("/").pop() ?? "", 10);

/**
 * Delete kept photos that no catch refers to any more. Run once per launch, after the saved
 * state has loaded. A photo kept at or after `before` may belong to a catch that is still being
 * stored, so it stays. Files are matched by their time: a URI has the rest of the name encoded,
 * the folder listing doesn't.
 */
export async function sweepPhotos(inUse: string[], before = Date.now()): Promise<void> {
	const doc = FileSystem.documentDirectory;
	if (!doc) return;
	const names = await FileSystem.readDirectoryAsync(doc + PHOTO_DIR).catch(() => [] as string[]);
	const keep = new Set(inUse.map(keptAt));
	for (const name of names) {
		const at = keptAt(name);
		if (!(at < before) || keep.has(at)) continue;
		await FileSystem.deleteAsync(doc + PHOTO_DIR + encodeURIComponent(name), { idempotent: true }).catch(
			() => undefined,
		);
	}
}
