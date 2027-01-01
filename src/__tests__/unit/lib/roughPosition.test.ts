import { beforeEach, describe, expect, it, vi } from "vitest";

const location = vi.hoisted(() => ({
	getForegroundPermissionsAsync: vi.fn(),
	requestForegroundPermissionsAsync: vi.fn(),
	getLastKnownPositionAsync: vi.fn(),
	getCurrentPositionAsync: vi.fn(),
	Accuracy: { Lowest: 1 },
}));
vi.mock("expo-location", () => location);

import { photoPosition, photoTaken, roughPosition } from "@/lib/roughPosition";

const warsaw = { coords: { latitude: 52.2, longitude: 21 } };
beforeEach(() => {
	vi.resetAllMocks();
	location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true });
	location.getLastKnownPositionAsync.mockResolvedValue(warsaw);
	location.getCurrentPositionAsync.mockResolvedValue(warsaw);
});

describe("roughly where the phone is", () => {
	it("is where it was last seen, without starting the GPS", async () => {
		expect(await roughPosition()).toEqual({ lat: 52.2, lng: 21 });
		expect(location.getCurrentPositionAsync).not.toHaveBeenCalled();
	});

	it("is looked up when the phone doesn't remember", async () => {
		location.getLastKnownPositionAsync.mockResolvedValue(null);
		expect(await roughPosition()).toEqual({ lat: 52.2, lng: 21 });
		// Android would otherwise open its location settings over the camera.
		expect(location.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: 1, mayShowUserSettingsDialog: false });
	});

	it("stays unknown without permission, and is never asked for", async () => {
		location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false });
		expect(await roughPosition()).toBeNull();
		expect(location.getLastKnownPositionAsync).not.toHaveBeenCalled();
		expect(location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
	});

	it("stays unknown when the lookup fails", async () => {
		location.getLastKnownPositionAsync.mockRejectedValue(new Error("off"));
		expect(await roughPosition()).toBeNull();
	});
});

describe("where a photo was taken", () => {
	it("is read from the photo, south and west as negative numbers", () => {
		const exif = { GPSLatitude: 33.9, GPSLatitudeRef: "S", GPSLongitude: 70.6, GPSLongitudeRef: "W" };
		expect(photoPosition(exif)).toEqual({ lat: -33.9, lng: -70.6 });
		expect(photoPosition({ GPSLatitude: -33.9, GPSLongitude: 151.2 })).toEqual({ lat: -33.9, lng: 151.2 });
	});

	it.each([
		[undefined],
		[null],
		[{}],
		[{ GPSLatitude: "52/1", GPSLongitude: 21 }],
		[{ GPSLatitude: 0, GPSLongitude: 0 }],
	])("is unknown for %j", (exif) => {
		expect(photoPosition(exif)).toBeNull();
	});
});

describe("when a photo was taken", () => {
	const at = (DateTimeOriginal?: unknown) => photoTaken({ DateTimeOriginal }).at;

	it("is the camera's clock, as the phone would show it", () => {
		expect(at("2026:07:14 22:05:09")).toBe(new Date(2026, 6, 14, 22, 5, 9).getTime());
	});

	it.each([
		["nothing", undefined],
		["an empty clock", "0000:00:00 00:00:00"],
		["a clock that was never set", "1980:01:01 00:00:00"],
		["the future", "2999:01:01 00:00:00"],
		["a day that doesn't exist", "2026:02:31 10:00:00"],
		["something else", 20260714],
	])("is unknown from %s", (_label, value) => {
		expect(at(value)).toBeNull();
	});

	it("comes with the place", () => {
		expect(photoTaken({ GPSLatitude: 50, GPSLongitude: 19 })).toEqual({ at: null, place: { lat: 50, lng: 19 } });
		expect(photoTaken(null)).toEqual({ at: null, place: null });
	});
});
