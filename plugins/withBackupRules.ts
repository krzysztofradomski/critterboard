import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AndroidConfig, type ConfigPlugin, withAndroidManifest, withDangerousMod } from "expo/config-plugins";

/**
 * Google's cloud backup holds 25 MB per app and skips the app altogether above that. One region pack
 * (model, map, icons) is about 100 MB, so without rules nobody's Dex would be backed up. Only the
 * database goes in: AsyncStorage keeps the Dex, catches and settings there. Packs are downloaded
 * again and photos stay out. Moving to a new phone by cable or Wi-Fi has no limit and copies everything.
 *
 * The database also holds places, chats and the secret of the online profile, so it is only backed
 * up where the phone encrypts it with its own screen lock first: never readable by Google, and not
 * at all before Android 9 or without a screen lock.
 */
const FILES = {
	// Android 12 and later
	"xml/data_extraction_rules.xml":
		'<data-extraction-rules><cloud-backup disableIfNoEncryptionCapabilities="true"><include domain="database" path="."/></cloud-backup></data-extraction-rules>',
	// Android 9 to 11
	"xml-v28/backup_rules.xml":
		'<full-backup-content><include domain="database" path="." requireFlags="clientSideEncryption"/></full-backup-content>',
	// Before: an include of a file that doesn't exist leaves everything else out.
	"xml/backup_rules.xml": '<full-backup-content><include domain="file" path="no_backup"/></full-backup-content>',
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
			const res = join(c.modRequest.platformProjectRoot, "app/src/main/res");
			for (const dir of ["xml", "xml-v28"]) mkdirSync(join(res, dir), { recursive: true });
			for (const [name, xml] of Object.entries(FILES)) {
				writeFileSync(join(res, name), `<?xml version="1.0" encoding="utf-8"?>\n${xml}\n`);
			}
			return c;
		},
	]);
};

export default withBackupRules;
