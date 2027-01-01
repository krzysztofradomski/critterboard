/**
 * Put the packs the app downloads on packs.critterboard.app (the R2 bucket `critterboard-packs`), which
 * mirrors packs/. Needs `npx wrangler login` in worker/. Run it after the pack files are committed:
 *
 *     pnpm run packs:upload
 *
 * Files that are already there are skipped. The pack JSONs name the files they need, and the manifest
 * names the packs, so they go last: a phone never sees a pack before its files are there.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const HOST = "https://packs.critterboard.app/";
const BUCKET = "critterboard-packs";

type Manifest = { packs: Record<string, { url: string }> };
type Pack = { modelUrl: string; mapUrl: string; icons: { url: string } };

const key = (url: string): string => {
	if (!url.startsWith(HOST)) throw new Error(`${url} is not on ${HOST}`);
	return url.slice(HOST.length);
};
const read = <T>(name: string): T => JSON.parse(readFileSync(`packs/${name}`, "utf8")) as T;

/** The MD5 of the file online (R2's ETag), past any cache; null when it isn't there. */
async function online(name: string): Promise<string | null> {
	const res = await fetch(`${HOST}${name}?check=${Date.now()}`, { method: "HEAD" });
	if (res.status === 404) return null;
	if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
	return (res.headers.get("etag") ?? "").replace(/^W\/|"/g, "");
}

async function upload(name: string): Promise<void> {
	const local = createHash("md5")
		.update(readFileSync(`packs/${name}`))
		.digest("hex");
	const there = await online(name);
	if (there === local) return console.log(`same      ${name}`);
	const json = name.endsWith(".json");
	// Phones with an installed pack check this file against the MD5 they know: a new one needs a new name.
	if (there !== null && !json) throw new Error(`${name} is online with other contents: give the new file a new name`);
	const args = ["--file", `../packs/${name}`, "--remote", "--content-type"];
	args.push(json ? "application/json" : "application/octet-stream");
	args.push("--cache-control", json ? "public, max-age=300" : "public, max-age=31536000, immutable");
	execFileSync("npx", ["wrangler", "r2", "object", "put", `${BUCKET}/${name}`, ...args], {
		cwd: "worker", // wrangler is installed there
		stdio: "inherit",
	});
	if ((await online(name)) !== local) throw new Error(`${name} didn't arrive whole`);
	console.log(`uploaded  ${name}`);
}

const packs = Object.values(read<Manifest>("v2/manifest.json").packs).map((p) => key(p.url));
const files = packs.map((name) => read<Pack>(name)).flatMap((p) => [p.modelUrl, p.mapUrl, p.icons.url].map(key));
for (const name of [...new Set(files), ...packs, "v2/manifest.json"]) await upload(name);
