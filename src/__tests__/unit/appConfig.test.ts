import { expect, it } from "vitest";

import app from "../../../app.json";
import de from "../../../locales/de.json";
import es from "../../../locales/es.json";
import pl from "../../../locales/pl.json";

it("Android: asks for no access to the photo library, as the system picker needs none", () => {
	const { permissions } = app.expo.android;
	expect(permissions).not.toContain("android.permission.READ_MEDIA_IMAGES");
	expect(permissions).not.toContain("android.permission.READ_EXTERNAL_STORAGE");
});

it("keeps the iOS permission texts out of Android's strings, where they fail the release build", () => {
	// Keys outside "ios" and "android" go to both platforms.
	for (const locale of [de, es, pl]) expect(Object.keys(locale)).toEqual(["ios"]);
});

it("translates every iOS permission text that app.json sets", () => {
	const keys = Object.keys(app.expo.ios.infoPlist).filter((k) => k.endsWith("UsageDescription"));
	for (const locale of [de, es, pl]) expect(Object.keys(locale.ios)).toEqual(expect.arrayContaining(keys));
});
