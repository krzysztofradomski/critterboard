import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AndroidConfig, type ConfigPlugin, withAndroidManifest, withDangerousMod } from "expo/config-plugins";

/**
 * Google's cloud backup holds 25 MB per app and skips the app altogether above that. One region pack
 * (model, map, icons) is about 100 MB, so without rules nobody's Dex would be backed up. Only the
 * database goes in: AsyncStorage keeps the Dex, catches and settings there. Packs are downloaded
 * again and photos stay out. Moving to a new phone by cable or Wi-Fi has no limit and copies everything.
 */
const INCLUDE = '<include domain="database" path="."/>';
const FILES = {
	// Android 12 and later
	"data_extraction_rules.xml": `<data-extraction-rules><cloud-backup>${INCLUDE}</cloud-backup></data-extraction-rules>`,
	// Android 11 and earlier
	"backup_rules.xml": `<full-backup-content>${INCLUDE}</full-backup-content>`,
};

const withBackupRules: ConfigPlugin = (config) => {
	const withManifest = withAndroidManifest(config, (c) => {
		const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
		Object.assign(app.$, {
			"android:dataExtractionRules": "@xml/data_extraction_rules",
			"android:fullBackupContent": "@xml/backup_rules",
		});
		return c;
	});
	return withDangerousMod(withManifest, [
		"android",
		(c) => {
			const dir = join(c.modRequest.platformProjectRoot, "app/src/main/res/xml");
			mkdirSync(dir, { recursive: true });
			for (const [name, xml] of Object.entries(FILES)) {
				writeFileSync(join(dir, name), `<?xml version="1.0" encoding="utf-8"?>\n${xml}\n`);
			}
			return c;
		},
	]);
};

export default withBackupRules;
