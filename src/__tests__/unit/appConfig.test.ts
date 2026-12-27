import { expect, it } from "vitest";

import app from "../../../app.json";

it("Android: asks for no access to the photo library, as the system picker needs none", () => {
	const { permissions } = app.expo.android;
	expect(permissions).not.toContain("android.permission.READ_MEDIA_IMAGES");
	expect(permissions).not.toContain("android.permission.READ_EXTERNAL_STORAGE");
});
