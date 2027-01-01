import * as Location from "expo-location";
import { useCallback } from "react";
import type { Aim } from "@/ai/scanCrops";
import { usePublishCatch } from "@/backend/hooks";
import type { Bug } from "@/data/bugs";
import { useT } from "@/i18n/helpers";
import { haptics } from "@/lib/haptics";
import { keepPhoto } from "@/lib/photos";
import type { Taken } from "@/lib/roughPosition";
import { shareForTraining } from "@/lib/shareTraining";
import { isRepeat } from "@/lib/streak";
import { isOnTop, useAppStore } from "@/store/useAppStore";
import { PB } from "@/tokens/pb";

export type AddCatchOpts = {
	/** 'manual': the player named the species themselves (no XP, never uploaded). */
	source?: "manual";
	/** The species' name in the player's language, for the toast. */
	name?: string;
	/** When and where a photo from the library was taken. Without it the bug is here and now. */
	taken?: Taken;
	/** Also share the photo for training ("Help train the model" tick); needs a photo. */
	share?: { kind: "manual" | "confirmed"; top3?: string[]; top3p?: number[]; aim?: Aim };
};

type Deps = {
	t: ReturnType<typeof useT>;
	publish: (bugId: string, at: number, lat?: number, lng?: number) => void;
};

/** How long publishing a catch waits for the position. */
const FIX_WAIT_MS = 2500;
/** Time to read the toast before the Dex opens. */
const TOAST_MS = 900;

/** An add is on its way to the Dex: more taps on any add button do nothing. */
let adding = false;

/** The phone's position if the OS allows it and it comes soon, else null. Never rejects. */
async function currentPosition(): Promise<{ lat: number; lng: number } | null> {
	try {
		if (!(await Location.getForegroundPermissionsAsync()).granted) return null;
		const pos = await Promise.race([
			Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
			new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_WAIT_MS)),
		]);
		return pos && { lat: pos.coords.latitude, lng: pos.coords.longitude };
	} catch {
		return null;
	}
}

/**
 * Add a scanned bug to the Dex: toast, save it at once, then back to the Dex. In the background
 * the catch gets its position (pinned on the player's own, private map whenever the OS allows
 * location) and, for a model catch, is published. Shared by Result's Add to Dex and "Name it yourself".
 */
export function addCatch(bug: Bug, photoUri: string | null, opts: AddCatchOpts = {}, { t, publish }: Deps): void {
	if (adding) return;
	adding = true;
	const { showToast, stack, dex, catchLog } = useAppStore.getState();
	const manual = opts.source === "manual";
	const name = opts.name ?? bug.name;
	haptics.success();
	const text = manual
		? t("nameIt.addedToast", { name })
		: isRepeat(bug.id, dex, catchLog)
			? t("result.againToast", { name, n: catchLog.filter((e) => e.id === bug.id).length + 1 })
			: t("result.caughtToast", { xp: bug.xp, tier: bug.tier });
	showToast({ text, icon: bug.emoji, bg: PB.green });
	const from = stack[stack.length - 1];
	setTimeout(() => {
		adding = false;
		if (isOnTop(from)) useAppStore.getState().go("dex");
	}, TOAST_MS);

	void (async () => {
		const at = Date.now();
		// A library photo belongs where it was taken, not where the phone is now.
		const position = opts.taken ? null : currentPosition();
		const keptUri = photoUri ? await keepPhoto(photoUri) : null;
		useAppStore.getState().catchBug(bug.id, {
			at,
			...(keptUri ? { photoUri: keptUri } : {}),
			...(manual ? { source: "manual" as const } : {}),
			...(opts.taken ? { takenAt: opts.taken.at, ...opts.taken.place } : {}),
		});
		if (opts.share && photoUri) {
			void shareForTraining({ bugId: bug.id, latin: bug.latin, photoUri: keptUri ?? photoUri, ...opts.share });
		}

		const coords = await position;
		const { catchLog, profile, setCatchLocation } = useAppStore.getState();
		if (!catchLog.some((c) => c.id === bug.id && c.at === at)) return; // removed again meanwhile
		if (coords) setCatchLocation(at, coords);
		if (manual) return;
		// Coordinates are only published for players who share them.
		const shared = profile.locationShareOn ? coords : null;
		publish(bug.id, at, shared?.lat, shared?.lng);
	})();
}

export function useAddCatch(): (bug: Bug, photoUri: string | null, opts?: AddCatchOpts) => void {
	const t = useT();
	const publish = usePublishCatch();
	return useCallback((bug, photoUri, opts) => addCatch(bug, photoUri, opts, { t, publish }), [publish, t]);
}
