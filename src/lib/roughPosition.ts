import * as Location from "expo-location";
import type { Position } from "@/ai/place";

/**
 * Roughly where the phone is, to know which species are likely: the square looked up is 2.5 degrees wide.
 * It never asks for anything, never leaves the phone and is null when unknown.
 */
export async function roughPosition(): Promise<Position | null> {
	try {
		if (!(await Location.getForegroundPermissionsAsync()).granted) return null;
		const { coords } =
			(await Location.getLastKnownPositionAsync()) ??
			(await Location.getCurrentPositionAsync({
				accuracy: Location.Accuracy.Lowest,
				mayShowUserSettingsDialog: false,
			}));
		return { lat: coords.latitude, lng: coords.longitude };
	} catch {
		return null;
	}
}

/** What a photo from the library says about itself; null where it says nothing. */
export type Taken = { at: number | null; place: Position | null };

/** No digital camera's clock was right before this: it was never set. */
const FIRST_YEAR = 1995;

export function photoTaken(exif: Record<string, unknown> | null | undefined): Taken {
	return { at: photoDate(exif?.DateTimeOriginal), place: photoPosition(exif) };
}

/** "2026:07:14 22:05:09", the camera's own clock: the day and hour the player remembers, wherever it was. */
function photoDate(value: unknown): number | null {
	const parts = typeof value === "string" ? /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(value) : null;
	if (!parts) return null;
	const [year, month, day, hour, minute, second] = parts.slice(1).map(Number) as [
		number,
		number,
		number,
		number,
		number,
		number,
	];
	const date = new Date(year, month - 1, day, hour, minute, second);
	const real = date.getMonth() === month - 1 && date.getDate() === day;
	return real && year >= FIRST_YEAR && date.getTime() <= Date.now() + 86_400_000 ? date.getTime() : null;
}

/** Where a photo from the library was taken, if it says so. */
export function photoPosition(exif: Record<string, unknown> | null | undefined): Position | null {
	const { GPSLatitude: lat, GPSLongitude: lng, GPSLatitudeRef, GPSLongitudeRef } = exif ?? {};
	if (typeof lat !== "number" || typeof lng !== "number" || !(lat || lng)) return null;
	return { lat: GPSLatitudeRef === "S" ? -Math.abs(lat) : lat, lng: GPSLongitudeRef === "W" ? -Math.abs(lng) : lng };
}
