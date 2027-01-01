// End-to-end check of the API's privacy and abuse rules against a local `wrangler dev`
// with a throwaway D1/KV/DO store. Run: npm run smoke (from worker/).

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = Number(process.env.SMOKE_PORT ?? 8799);
const BASE = `http://127.0.0.1:${PORT}`;
const persist = mkdtempSync(join(tmpdir(), "critterboard-smoke-"));
const wrangler = (...args) => execFileSync("npx", ["wrangler", ...args], { stdio: "pipe" });

wrangler("d1", "execute", "critterboard", "--local", "--persist-to", persist, "--file=schema.sql");
// A player who follows more people than one D1 query takes parameters (100).
const FAN = "smoke_fan_of_many";
const seed = join(persist, "seed.sql");
writeFileSync(
	seed,
	`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 120)
	 INSERT INTO follows (follower_id, followee_id, created_at) SELECT '${FAN}', 'crowd_' || i, 0 FROM n;`,
);
wrangler("d1", "execute", "critterboard", "--local", "--persist-to", persist, `--file=${seed}`);
const dev = spawn(
	"npx",
	[
		"wrangler",
		"dev",
		"--port",
		String(PORT),
		"--persist-to",
		persist,
		"--var",
		"JWT_SECRET:smoke-only-secret",
		"--var",
		"TRAINING_ADMIN_TOKEN:smoke-admin",
		"--var",
		"TRAINING_DAILY_CAP:3",
	],
	{
		stdio: "ignore",
	},
);

async function call(method, path, token, body) {
	const res = await fetch(BASE + path, {
		method,
		headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
		body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
	});
	const text = await res.text();
	return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function user(name, visible, id = `smoke_${name}_${Math.random().toString(36).slice(2, 10)}`) {
	const auth = await call("POST", "/v1/auth", null, { userId: id, secret: "s".repeat(40) + name });
	assert.equal(auth.status, 200, `auth ${name}`);
	const u = { id, token: auth.body.token };
	if (visible !== undefined) {
		const p = await call("POST", "/v1/profile", u.token, { displayName: name, leaderboardVisible: visible });
		assert.equal(p.status, 204, `profile ${name}`);
	}
	return u;
}

const ids = (page) => page.body.entries.map((e) => e.userId);

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(200).fill(7)]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...new Array(200).fill(7)]);
async function upload(token, meta, bytes = JPEG) {
	const fd = new FormData();
	fd.append("meta", JSON.stringify(meta));
	fd.append("photo", new Blob([bytes], { type: "image/jpeg" }), "p.jpg");
	const res = await fetch(`${BASE}/v1/training`, {
		method: "POST",
		headers: token ? { Authorization: `Bearer ${token}` } : {},
		body: fd,
	});
	return { status: res.status, body: await res.json().catch(() => null) };
}
const contribution = (id, over = {}) => ({
	id,
	bug_id: "adalia-bipunctata",
	latin: "Adalia bipunctata",
	kind: "manual",
	top3: [{ bug_id: "coccinella-septempunctata", p: 0.4 }],
	model_version: 7,
	pack_version: 14,
	aim: { tap: [0.5, 0.5] },
	credit_name: "Ann",
	licence: "CC-BY-4.0",
	at: Date.now(),
	...over,
});
const adminGet = async (path, token = "smoke-admin") => {
	const res = await fetch(BASE + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
	return {
		status: res.status,
		body: res.headers.get("Content-Type")?.includes("json")
			? await res.json()
			: new Uint8Array(await res.arrayBuffer()),
	};
};
const NOW = Date.now();

try {
	for (let i = 0; ; i++) {
		try {
			await fetch(`${BASE}/`);
			break;
		} catch {
			if (i > 120) throw new Error("wrangler dev did not start");
			await new Promise((r) => setTimeout(r, 500));
		}
	}

	const ann = await user("Ann", true);
	const ben = await user("Ben", true);
	const hid = await user("Hid"); // registered, never synced a profile
	const off = await user("Off", false); // explicitly hidden

	// 3: a fresh login is hidden. 1: a hidden caller who triggers a cache rebuild isn't cached in.
	assert.equal((await call("POST", "/v1/catches", hid.token, { bugId: "adalia-bipunctata", at: NOW })).status, 204);
	for (const scope of ["global", "weekly"]) {
		const forHidden = await call("GET", `/v1/leaderboard?scope=${scope}`, off.token);
		assert.ok(!ids(forHidden).includes(off.id) && !ids(forHidden).includes(hid.id), `${scope}: hidden users absent`);
		const forAnn = await call("GET", `/v1/leaderboard?scope=${scope}`, ann.token);
		assert.deepEqual(
			ids(forAnn).sort(),
			[ann.id, ben.id].sort(),
			`${scope}: only visible users, also for the next caller`,
		);
	}

	// 2: suggestions only list visible users and carry no invented reason.
	const sugg = await call("GET", "/v1/friends?scope=suggested", off.token);
	assert.deepEqual(ids(sugg).sort(), [ann.id, ben.id].sort());
	assert.ok(sugg.body.entries.every((e) => e.reason === undefined));

	// 9: made-up species score nothing; a real one scores its listed XP.
	await call("POST", "/v1/catches", ann.token, { bugId: "adalia-bipunctata", at: NOW - 1000 });
	await call("POST", "/v1/catches/batch", ann.token, {
		catches: [
			{ bugId: "fake-bug-1", at: NOW },
			{ bugId: "fake-bug-2", at: NOW },
		],
	});
	const annXp = (await call("GET", "/v1/leaderboard?scope=global", ann.token)).body.entries.find(
		(e) => e.userId === ann.id,
	).xp;
	assert.equal(annXp, 90, "only the real species counts");

	// 10: single uploads get the batch's checks.
	assert.equal(
		(await call("POST", "/v1/catches", ann.token, { bugId: "adalia-bipunctata", at: 32_503_680_000_000 })).status,
		400,
		"year 3000",
	);
	assert.equal((await call("POST", "/v1/catches", ann.token, { bugId: "adalia-bipunctata" })).status, 400, "no time");
	assert.equal((await call("POST", "/v1/catches", ann.token, { bugId: "Bad Id", at: NOW })).status, 400, "bad id");
	assert.equal(
		(await call("POST", "/v1/catches", ann.token, { bugId: "adalia-bipunctata", at: NOW - 5, lat: "x", lng: 1 }))
			.status,
		204,
		"bad coords dropped, catch kept",
	);

	// 12: bounded fields, safe JSON; a rejected name still applies the privacy fields (3).
	assert.equal((await call("POST", "/v1/catches", ann.token, "{not json")).status, 400, "bad json");
	assert.equal(
		(
			await call("POST", "/v1/profile", ann.token, {
				displayName: "Ann",
				avatarEmoji: "x".repeat(100),
				leaderboardVisible: true,
			})
		).status,
		400,
	);
	assert.equal(
		(await call("POST", "/v1/profile", ann.token, { displayName: "x".repeat(5000), leaderboardVisible: true })).status,
		422,
	);
	assert.equal(
		(await call("POST", "/v1/profile", ben.token, { displayName: "Spicy Grape", leaderboardVisible: false })).status,
		422,
	);
	const afterHide = await call("GET", "/v1/leaderboard?scope=global", ann.token);
	assert.deepEqual(ids(afterHide), [ann.id], "Ben hid despite the rejected name, and drops off at once");
	assert.equal(afterHide.body.entries[0].displayName, "Ann", "overlong name kept the old one");
	await call("POST", "/v1/profile", ben.token, { displayName: "Ben", leaderboardVisible: true });

	// 11: no ghost targets, one "followed you" per person however often they re-follow.
	assert.equal((await call("POST", "/v1/follows/nobody_at_all_123", ann.token)).status, 404);
	for (const method of ["POST", "POST", "DELETE", "POST", "DELETE", "POST"])
		await call(method, `/v1/follows/${ben.id}`, ann.token);
	const benFeed = await call("GET", "/v1/feed", ben.token);
	assert.equal(benFeed.body.events.filter((e) => e.kind === "follow" && e.actor.userId === ann.id).length, 1);

	// A follower hears about a visible player's catch, not about one made while hidden.
	const caught = async (at) => (await call("GET", "/v1/feed", ann.token)).body.events.some((e) => e.at === at);
	const benCatches = (at) => call("POST", "/v1/catches", ben.token, { bugId: "adalia-bipunctata", at });
	await benCatches(NOW - 20_001);
	assert.ok(await caught(NOW - 20_001), "a visible player's catch reaches followers");
	await call("POST", "/v1/profile", ben.token, { displayName: "Ben", leaderboardVisible: false });
	assert.ok(!(await caught(NOW - 20_001)), "hiding takes earlier catches out of followers' feeds");
	await benCatches(NOW - 20_000);
	assert.ok(!(await caught(NOW - 20_000)), "a hidden player's catch does not");
	await call("POST", "/v1/profile", ben.token, { displayName: "Ben", leaderboardVisible: true });

	// The friends board works however many people one follows, and lists the visible ones and oneself.
	const fan = await user("Fan", undefined, FAN);
	assert.equal((await call("POST", `/v1/follows/${ben.id}`, fan.token)).status, 204);
	const board = await call("GET", "/v1/leaderboard?scope=friends", fan.token);
	assert.equal(board.status, 200, "friends board of a player who follows many");
	assert.deepEqual(ids(board).sort(), [ben.id, fan.id].sort());

	// Shared sightings: other players' located catches near a point, nearest first, without user ids.
	// Own, unlocated, older than a year and far-away catches never show; cleared locations vanish.
	const near = (who, lat = 50.06, lng = 19.94) => call("GET", `/v1/sightings/nearby?lat=${lat}&lng=${lng}`, who.token);
	await call("POST", "/v1/catches", ann.token, { bugId: "aglais-io", at: NOW - 10, lat: 50.07, lng: 19.95 });
	await call("POST", "/v1/catches", ann.token, { bugId: "adalia-bipunctata", at: NOW - 11, lat: 50.5, lng: 19.94 });
	await call("POST", "/v1/catches/batch", ann.token, {
		catches: [{ bugId: "aglais-io", at: NOW - 400 * 86_400_000, lat: 50.06, lng: 19.94 }],
	});
	await call("POST", "/v1/catches", ann.token, { bugId: "aglais-io", at: NOW - 12, lat: 52.23, lng: 21.0 }); // Warsaw: outside the box
	await call("POST", "/v1/catches", ben.token, { bugId: "aglais-io", at: NOW - 13, lat: 50.06, lng: 19.94 }); // Ben's own
	const forBen = await near(ben);
	assert.equal(forBen.status, 200);
	assert.deepEqual(
		forBen.body.sightings.map((x) => x.lat),
		[50.07, 50.5],
		"nearest first; own, old and far ones absent",
	);
	assert.ok(
		forBen.body.sightings.every((x) => Object.keys(x).sort().join() === "at,bugId,lat,lng"),
		"anonymous",
	);
	assert.equal((await near(ben, "x", 1)).status, 400, "bad location");
	// Removing one pin takes that catch off other players' maps, and only the player's own catch.
	const unpin = (who, body) => call("POST", "/v1/catches/clear-location", who.token, body);
	const spots = async () => (await near(ben)).body.sightings.map((x) => x.lat);
	assert.equal((await unpin(ben, { bugId: "aglais-io", at: NOW - 10 })).status, 204);
	assert.deepEqual(await spots(), [50.07, 50.5], "someone else's catch keeps its place");
	assert.equal((await unpin(ann, { bugId: "aglais-io", at: NOW - 10 })).status, 204);
	assert.deepEqual(await spots(), [50.5], "the removed pin is gone, the others stay");
	assert.equal((await unpin(ann, { bugId: "aglais-io" })).status, 400, "which catch?");
	assert.equal((await call("DELETE", "/v1/catches/locations", ann.token)).status, 204);
	assert.equal((await near(ben)).body.sightings.length, 0, "cleared locations are gone");

	// Training contributions: auth, validation, idempotency, daily cap, export, delete.
	assert.equal((await upload(null, contribution("c_smokeAnn001"))).status, 401, "training needs a login");
	assert.equal((await upload(ann.token, contribution("c_smokeAnn001"))).status, 201, "upload stored");
	assert.equal((await upload(ann.token, contribution("c_smokeAnn001"))).status, 200, "same id again: no-op");
	assert.equal((await upload(ben.token, contribution("c_smokeAnn001"))).status, 409, "someone else's id refused");
	assert.equal(
		(await upload(ann.token, contribution("c_smokeBad001", { bug_id: "not-a-species" }))).status,
		400,
		"unknown species",
	);
	assert.equal((await upload(ann.token, contribution("c_smokeBad002"), PNG)).status, 400, "not a JPEG");
	assert.equal((await upload(ann.token, contribution("c_smokeBad003", { kind: "auto" }))).status, 400, "bad kind");
	assert.equal((await upload(ann.token, contribution("c_smokeAnn002", { kind: "confirmed", aim: {} }))).status, 201);
	assert.equal(
		(await upload(ann.token, contribution("c_smokeAnn003", { aim: { reticle: [0.5, 0.46, 0.36] } }))).status,
		201,
	);
	assert.equal((await upload(ann.token, contribution("c_smokeAnn004"))).status, 429, "daily cap (3 in the smoke run)");
	assert.deepEqual((await call("GET", "/v1/training/mine", ann.token)).body, { count: 3 });

	assert.equal((await adminGet("/v1/training/export", null)).status, 401, "export needs the admin token");
	assert.equal((await adminGet("/v1/training/export", "wrong")).status, 401);
	const exp1 = await adminGet("/v1/training/export?since=0");
	assert.equal(exp1.status, 200);
	assert.equal(exp1.body.items.length, 3);
	assert.ok(
		exp1.body.items.every((x) => x.object && x.contributor && x.user_id === undefined && x.lat === undefined),
		"pseudonymous, no location",
	);
	const photo = await adminGet(exp1.body.items[0].object, null);
	assert.equal(photo.status, 200, "signed link serves the photo");
	assert.deepEqual([...photo.body], [...JPEG], "the same bytes");
	const tampered = exp1.body.items[0].object.replace(/sig=([0-9a-f])/, (_, c) => `sig=${c === "0" ? "1" : "0"}`);
	assert.equal((await adminGet(tampered, null)).status, 404, "tampered link refused");

	assert.equal((await upload(ben.token, contribution("c_smokeBen001", { credit_name: "" }))).status, 201);
	assert.deepEqual(
		(await call("DELETE", "/v1/training/mine", ben.token)).body,
		{ deleted: 1 },
		"Delete my shared photos",
	);
	assert.deepEqual((await call("GET", "/v1/training/mine", ben.token)).body, { count: 0 });
	const afterDelete = await adminGet("/v1/training/export?since=0");
	assert.ok(
		afterDelete.body.deleted.some((d) => d.id === "c_smokeBen001"),
		"deletions are listed so pulled copies can be removed",
	);

	// 5: deleting Ann also scrubs Ann's "followed you" from Ben (someone she followed).
	assert.equal((await call("DELETE", "/v1/account", ann.token)).status, 204);
	assert.equal(
		(await adminGet("/v1/training/export?since=0")).body.items.length,
		0,
		"account deletion removes the player's photos",
	);
	const benAfter = await call("GET", "/v1/feed", ben.token);
	assert.ok(!benAfter.body.events.some((e) => e.actor.userId === ann.id), "no events naming a deleted user");

	// Reporting and blocking, on the real D1: the two no longer see each other, and a ban stops writing.
	const [dan, eve] = [await user("Dan", true), await user("Eve", true)];
	assert.equal((await call("POST", `/v1/reports/${eve.id}`, dan.token, { reason: "name" })).status, 204);
	assert.equal((await call("POST", `/v1/blocks/${eve.id}`, dan.token)).status, 204);
	assert.ok(!ids(await call("GET", "/v1/leaderboard?scope=global", dan.token)).includes(eve.id));
	assert.ok(!ids(await call("GET", "/v1/leaderboard?scope=global", eve.token)).includes(dan.id));
	assert.ok(!ids(await call("GET", "/v1/friends?scope=suggested", eve.token)).includes(dan.id));
	assert.deepEqual(ids(await call("GET", "/v1/friends?scope=blocked", dan.token)), [eve.id]);
	assert.equal((await call("GET", "/v1/sightings/nearby?lat=52&lng=21", dan.token)).status, 200);
	assert.equal((await call("DELETE", `/v1/blocks/${eve.id}`, dan.token)).status, 204);
	assert.ok(ids(await call("GET", "/v1/leaderboard?scope=global", dan.token)).includes(eve.id));

	// 13: auth is rate-limited per IP, 10 a minute. A new minute may start halfway: of 21, one minute gets 11.
	let limited = false;
	for (let i = 0; i < 21 && !limited; i++) {
		limited =
			(await call("POST", "/v1/auth", null, { userId: `smoke_rl_${i}_abcdef`, secret: "s".repeat(40) })).status === 429;
	}
	assert.ok(limited, "auth answers 429 past the limit");

	console.log("smoke: all checks passed");
} finally {
	dev.kill();
	rmSync(persist, { recursive: true, force: true });
}
