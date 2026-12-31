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

/** Where a photo from the library was taken, if it says so. */
export function photoPosition(exif: Record<string, unknown> | null | undefined): Position | null {
	const { GPSLatitude: lat, GPSLongitude: lng, GPSLatitudeRef, GPSLongitudeRef } = exif ?? {};
	if (typeof lat !== "number" || typeof lng !== "number" || !(lat || lng)) return null;
	return { lat: GPSLatitudeRef === "S" ? -Math.abs(lat) : lat, lng: GPSLongitudeRef === "W" ? -Math.abs(lng) : lng };
}
