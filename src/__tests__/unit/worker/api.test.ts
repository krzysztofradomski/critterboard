import { beforeEach, describe, expect, it, vi } from "vitest";

import { type Api, cloudflare } from "./cloudflare";

// By a path in a variable: the worker is typed for Cloudflare's runtime and has its own type check,
// which this project's must not repeat with React Native's types.
const WORKER = "../../../../worker/src/index";
const api: Api = await import(/* @vite-ignore */ `${WORKER}.ts`);

const NOW = Date.now();
const LADY = "adalia-bipunctata"; // 90 XP
let cf: ReturnType<typeof cloudflare>;

async function call(method: string, path: string, token?: string | null, body?: unknown, headers = {}) {
	const res = await api.default.fetch(
		new Request(`https://api.test${path}`, {
			method,
			headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
			body: body === undefined || body instanceof FormData || typeof body === "string" ? body : JSON.stringify(body),
		}),
		cf.env,
	);
	const text = await res.clone().text();
	return { status: res.status, headers: res.headers, body: text.startsWith("{") ? JSON.parse(text) : text };
}

const secretOf = (id: string) => `${id}-${"s".repeat(40)}`;
type Player = { id: string; token: string };
/** Log a new player in; with `visible` their profile is sent too. */
async function player(name: string, visible?: boolean): Promise<Player> {
	const id = `player_${name}`;
	const { body } = await call("POST", "/v1/auth", null, { userId: id, secret: secretOf(id) });
	if (visible !== undefined) {
		const sent = await call("POST", "/v1/profile", body.token, {
			displayName: name,
			leaderboardVisible: visible,
			avatarEmoji: "🐞",
			country: "Poland",
		});
		expect(sent.status).toBe(204);
	}
	return { id, token: body.token };
}
const names = async (scope: string, who: Player) =>
	(await call("GET", `/v1/leaderboard?scope=${scope}`, who.token)).body.entries.map(
		(e: { displayName: string }) => e.displayName,
	);
const catches = (who: Player, over: object = {}) =>
	call("POST", "/v1/catches", who.token, { bugId: LADY, at: NOW, ...over });
const feed = async (who: Player) => (await call("GET", "/v1/feed", who.token)).body.events;

beforeEach(() => {
	cf = cloudflare(api);
});

describe("logging in", () => {
	it("the first login registers the player's secret; after that only the same secret gets in", async () => {
		const ann = await player("Ann");
		expect((await call("GET", "/v1/identity", ann.token)).body).toMatchObject({ id: ann.id });
		const login = (secret: string) => call("POST", "/v1/auth", null, { userId: ann.id, secret });
		expect((await login(secretOf(ann.id))).status).toBe(200);
		expect((await login("x".repeat(40))).status).toBe(401);
	});

	it.each([
		["not JSON", "{oops"],
		["no id", { secret: "s".repeat(40) }],
		["a short secret", { userId: "player_Ann", secret: "short" }],
	])("is refused with %s", async (_label, body) => {
		expect((await call("POST", "/v1/auth", null, body)).status).toBe(400);
	});

	it("every other request needs a valid login", async () => {
		const { token } = await player("Ann");
		const [head, claims, signature] = token.split(".") as [string, string, string];
		const other = btoa(JSON.stringify({ sub: "player_Ben", exp: NOW })).replace(/=+$/, "");
		for (const bad of [null, "nonsense", `${head}.${claims}.!`, `${head}.${other}.${signature}`]) {
			expect((await call("GET", "/v1/identity", bad)).status).toBe(401);
		}
		vi.useFakeTimers({ now: NOW + 8 * 86_400_000 }); // a login lasts a week
		expect((await call("GET", "/v1/identity", token)).status).toBe(401);
		vi.useRealTimers();
	});

	it("too many logins or requests are told to wait", async () => {
		const { token } = await player("Ann");
		cf.limits.login = false;
		expect((await call("POST", "/v1/auth", null, {})).status).toBe(429);
		cf.limits.calls = false;
		expect((await call("GET", "/v1/identity", token)).status).toBe(429);
	});
});

describe("catches and boards", () => {
	it("a species counts once, by the server's own XP; an unknown one counts nothing", async () => {
		const ann = await player("Ann", true);
		expect((await catches(ann)).status).toBe(204);
		expect((await catches(ann)).status).toBe(204); // the same upload again
		await call("POST", "/v1/catches/batch", ann.token, {
			catches: [
				{ bugId: LADY, at: NOW - 1000 },
				{ bugId: "made-up", at: NOW },
			],
		});
		const { body } = await call("GET", "/v1/leaderboard?scope=weekly", ann.token);
		expect(body).toMatchObject({ selfRank: 1, totalCount: 1 });
		expect(body.entries[0]).toMatchObject({ xp: 90, catches: 2, isSelf: true, avatarEmoji: "🐞", country: "Poland" });
	});

	it.each([
		["a species id that isn't one", { bugId: "Bad Id" }],
		["a time far in the future", { at: 32_503_680_000_000 }],
		["no time", { at: null }],
	])("a catch with %s is refused", async (_label, over) => {
		const ann = await player("Ann", true);
		expect((await catches(ann, over)).status).toBe(400);
		const batch = { catches: [{ bugId: LADY, at: NOW, ...over }] };
		expect((await call("POST", "/v1/catches/batch", ann.token, batch)).status).toBe(400);
	});

	it("an empty batch is refused", async () => {
		const ann = await player("Ann");
		expect((await call("POST", "/v1/catches/batch", ann.token, { catches: [] })).status).toBe(400);
	});

	it("hidden players are on no board, also right after hiding; friends see a page at a time", async () => {
		const [ann, ben] = [await player("Ann", true), await player("Ben", true)];
		await player("Hid");
		expect((await names("global", ann)).sort()).toEqual(["Ann", "Ben"]);
		await call("POST", "/v1/profile", ben.token, { displayName: "Ben", leaderboardVisible: false });
		expect(await names("global", ann)).toEqual(["Ann"]);
		expect(await names("weekly", ben)).toEqual(["Ann"]);

		await call("POST", `/v1/follows/${ann.id}`, ben.token);
		const page = (await call("GET", "/v1/leaderboard?scope=friends&limit=1", ben.token)).body;
		expect(page).toMatchObject({ totalCount: 2, nextCursor: "1", selfRank: null });
		const rest = (await call("GET", "/v1/leaderboard?scope=friends&limit=1&cursor=1", ben.token)).body;
		expect(rest).toMatchObject({ nextCursor: null });
		expect(rest.entries).toHaveLength(1);
	});

	it("the boards are rebuilt on a schedule", async () => {
		await player("Ann", true);
		await api.default.scheduled(null, cf.env, null);
		expect([...cf.boards.values()].map((b) => JSON.parse(b).entries)).toEqual([
			[expect.objectContaining({ displayName: "Ann" })],
			[expect.objectContaining({ displayName: "Ann" })],
		]);
	});
});

describe("a player's name", () => {
	it.each(["", "x".repeat(40), "5hit bug"])("%j is refused, but hiding still works", async (displayName) => {
		const ann = await player("Ann", true);
		const answer = await call("POST", "/v1/profile", ann.token, { displayName, leaderboardVisible: false });
		expect(answer.status).toBe(422);
		expect((await call("GET", "/v1/identity", ann.token)).body.displayName).toBe("Ann");
		expect(await names("global", ann)).toEqual([]);
	});

	it("a profile without the visibility choice is refused", async () => {
		const ann = await player("Ann");
		expect((await call("POST", "/v1/profile", ann.token, { displayName: "Ann" })).status).toBe(400);
	});
});

describe("friends and the feed", () => {
	it("a follower hears about catches, and the followed about the follow, once", async () => {
		const [ann, ben] = [await player("Ann", true), await player("Ben", true)];
		const follow = (method: string) => call(method, `/v1/follows/${ben.id}`, ann.token);
		for (const method of ["POST", "POST", "DELETE", "POST"]) expect((await follow(method)).status).toBe(204);
		expect(await feed(ben)).toEqual([expect.objectContaining({ kind: "follow" })]);

		await catches(ben);
		expect(await feed(ann)).toEqual([expect.objectContaining({ kind: "catch", bugId: LADY })]);
		const page = (await call("GET", "/v1/feed?limit=1&cursor=1", ann.token)).body;
		expect(page).toMatchObject({ events: [], nextCursor: null });

		await call("POST", "/v1/profile", ben.token, { displayName: "Ben", leaderboardVisible: false });
		expect(await feed(ann)).toEqual([]);
	});

	it("lists who a player follows, who follows them, and whom they could follow", async () => {
		const [ann, ben, cat] = [await player("Ann", true), await player("Ben", true), await player("Cat", true)];
		await call("POST", `/v1/follows/${ben.id}`, ann.token);
		await call("POST", `/v1/follows/${ann.id}`, ben.token);
		await call("POST", `/v1/follows/${ann.id}`, cat.token);
		const list = async (scope: string) =>
			(await call("GET", `/v1/friends?scope=${scope}`, ann.token)).body.entries.map(
				(e: { displayName: string; rel: string }) => `${e.displayName} ${e.rel}`,
			);
		expect(await list("following")).toEqual(["Ben following"]);
		expect((await list("followers")).sort()).toEqual(["Ben mutual", "Cat follower"]);
		expect(await list("suggested")).toEqual(["Cat suggested"]);
	});

	it("nobody can follow themselves, or someone who doesn't exist", async () => {
		const ann = await player("Ann");
		expect((await call("POST", `/v1/follows/${ann.id}`, ann.token)).status).toBe(400);
		expect((await call("POST", "/v1/follows/nobody_123", ann.token)).status).toBe(404);
	});
});

describe("sightings nearby", () => {
	const near = async (who: Player, query = "lat=50&lng=19") => call("GET", `/v1/sightings/nearby?${query}`, who.token);

	it("are other players' catches, nearest first, without a name, until the place is removed", async () => {
		const [ann, ben] = [await player("Ann", true), await player("Ben", true)];
		await catches(ann, { at: NOW - 1, lat: 50.5, lng: 19 });
		await catches(ann, { at: NOW - 2, lat: 50.1, lng: 19 });
		await catches(ann, { at: NOW - 3, lat: 58, lng: 19 }); // far away
		await catches(ann, { at: NOW - 4, lat: "x", lng: 19 }); // kept, without a place
		await catches(ben, { at: NOW - 5, lat: 50, lng: 19 }); // the player's own
		const { sightings } = (await near(ben)).body;
		expect(sightings).toEqual([
			{ bugId: LADY, at: NOW - 2, lat: 50.1, lng: 19 },
			{ bugId: LADY, at: NOW - 1, lat: 50.5, lng: 19 },
		]);

		const clear = (body: object) => call("POST", "/v1/catches/clear-location", ann.token, body);
		expect((await clear({ bugId: LADY })).status).toBe(400);
		expect((await clear({ bugId: LADY, at: NOW - 2 })).status).toBe(204);
		expect((await near(ben)).body.sightings).toHaveLength(1);
		await call("DELETE", "/v1/catches/locations", ann.token);
		expect((await near(ben)).body.sightings).toEqual([]);
	});

	it.each(["lat=50", "lat=x&lng=1", "lat=91&lng=1"])("%s is no place", async (query) => {
		expect((await near(await player("Ann"), query)).status).toBe(400);
	});
});

describe("photos shared for training", () => {
	const meta = (id: string, over: object = {}) => ({
		id,
		bug_id: LADY,
		latin: "Adalia bipunctata",
		kind: "manual",
		top3: [],
		model_version: 7,
		pack_version: 14,
		aim: {},
		credit_name: "Ann",
		licence: "CC-BY-4.0",
		at: NOW,
		...over,
	});
	const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 200 }, () => 7)]);
	const share = (who: Player | null, info: unknown, bytes = JPEG) => {
		const form = new FormData();
		form.append("meta", typeof info === "string" ? info : JSON.stringify(info));
		form.append("photo", new Blob([bytes], { type: "image/jpeg" }), "p.jpg");
		return call("POST", "/v1/training", who?.token, form);
	};
	const exported = (token = "test-admin", query = "since=0") => call("GET", `/v1/training/export?${query}`, token);

	it("are stored once, up to the daily limit, and only as a photo of a known species", async () => {
		const [ann, ben] = [await player("Ann"), await player("Ben")];
		expect((await share(null, meta("c_photo0001"))).status).toBe(401);
		expect((await share(ann, meta("c_photo0001"))).status).toBe(201);
		expect((await share(ann, meta("c_photo0001"))).status).toBe(200);
		expect((await share(ben, meta("c_photo0001"))).status).toBe(409);
		expect((await share(ann, "{oops")).status).toBe(400);
		expect((await share(ann, meta("c_photo0002", { bug_id: "made-up" }))).status).toBe(400);
		expect((await share(ann, meta("c_photo0002"), new Uint8Array(200))).status).toBe(400);
		expect((await share(ann, meta("c_photo0002"), new Uint8Array(0))).status).toBe(400);
		expect((await call("POST", "/v1/training", ann.token, "no form")).status).toBe(400);
		expect((await share(ann, meta("c_photo0002"))).status).toBe(201);
		expect((await share(ann, meta("c_photo0003"))).status).toBe(429);
		expect((await call("GET", "/v1/training/mine", ann.token)).body).toEqual({ count: 2 });
	});

	it("reach only the developer, through links that can't be changed, and never say who took them", async () => {
		const ann = await player("Ann");
		await share(ann, meta("c_photo0001"));
		expect((await exported("wrong")).status).toBe(401);
		const { items } = (await exported()).body;
		expect(items).toHaveLength(1);
		expect(JSON.stringify(items)).not.toContain(ann.id);
		const link: string = items[0].object;
		expect((await call("GET", link)).headers.get("Content-Type")).toBe("image/jpeg");
		expect((await call("GET", link.replace("exp=", "exp=1"))).status).toBe(404);
	});

	it("are exported a page at a time, only those shared since the last export", async () => {
		const ann = await player("Ann");
		await share(ann, meta("c_photo0001"));
		const { next } = (await exported("test-admin", "limit=1")).body;
		expect(next).toBeGreaterThan(0);
		expect((await exported("test-admin", `since=${next}`)).body).toMatchObject({ items: [], next: null });
	});

	it("can't be exported at all without a developer's token on the server", async () => {
		Object.assign(cf.env, { TRAINING_ADMIN_TOKEN: undefined });
		expect((await exported()).status).toBe(404);
	});

	it("leave no file behind when they can't be listed", async () => {
		const ann = await player("Ann");
		const { prepare } = cf.env.DB;
		vi.spyOn(cf.env.DB, "prepare").mockImplementation((sql) => {
			if (sql.startsWith("INSERT INTO contributions")) throw new Error("the database is full");
			return prepare(sql);
		});
		expect((await share(ann, meta("c_photo0001"))).status).toBe(500);
		expect(cf.photos.size).toBe(0);
	});

	it("are gone after the player deletes them, and the developer is told", async () => {
		const ann = await player("Ann");
		await share(ann, meta("c_photo0001"));
		expect((await call("DELETE", "/v1/training/mine", ann.token)).body).toEqual({ deleted: 1 });
		expect(cf.photos.size).toBe(0);
		expect((await exported()).body).toMatchObject({ items: [], deleted: [{ id: "c_photo0001" }] });
	});
});

it("deleting an account removes the player everywhere, also from other players' feeds", async () => {
	const [ann, ben] = [await player("Ann", true), await player("Ben", true)];
	await call("POST", `/v1/follows/${ben.id}`, ann.token);
	await catches(ann, { lat: 50, lng: 19 });
	expect((await call("DELETE", "/v1/account", ann.token)).status).toBe(204);
	expect((await call("GET", "/v1/identity", ann.token)).status).toBe(404);
	expect(await names("global", ben)).toEqual(["Ben"]);
	expect(await feed(ben)).toEqual([]);
	expect((await call("GET", "/v1/sightings/nearby?lat=50&lng=19", ben.token)).body.sightings).toEqual([]);
});

describe("every answer", () => {
	it("tells browsers which site may read it", async () => {
		const origin = async (env: object, from: string) => {
			Object.assign(cf.env, env);
			return (await call("OPTIONS", "/v1/feed", null, undefined, { Origin: from })).headers.get(
				"Access-Control-Allow-Origin",
			);
		};
		expect(await origin({}, "https://a.test")).toBe("*");
		const env = { CORS_ORIGIN: "https://a.test, https://b.test" };
		expect(await origin(env, "https://b.test")).toBe("https://b.test");
		expect(await origin(env, "https://evil.test")).toBe("https://a.test");
	});

	it("is JSON also when something is missing or broken", async () => {
		const { token } = await player("Ann");
		expect((await call("GET", "/v1/nothing", token)).status).toBe(404);
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		Object.assign(cf.env, { DB: null });
		expect(await call("GET", "/v1/identity", token)).toMatchObject({ status: 500, body: { error: "internal error" } });
		vi.restoreAllMocks();
	});
});

describe("reporting and blocking", () => {
	const block = (who: Player, whom: Player) => call("POST", `/v1/blocks/${whom.id}`, who.token);
	const friends = async (scope: string, who: Player) =>
		(await call("GET", `/v1/friends?scope=${scope}`, who.token)).body.entries.map(
			(e: { displayName: string }) => e.displayName,
		);

	it("two players stop seeing each other everywhere, whoever blocked whom", async () => {
		const [ann, ben, cat] = [await player("Ann", true), await player("Ben", true), await player("Cat", true)];
		await call("POST", `/v1/follows/${ben.id}`, ann.token);
		await call("POST", `/v1/follows/${ann.id}`, ben.token);
		await catches(ben, { lat: 52.1, lng: 21.1 });
		expect(await feed(ann)).toHaveLength(2); // Ben followed her and caught something

		expect((await block(ann, ben)).status).toBe(204);
		expect((await block(ann, ben)).status).toBe(204); // twice is fine
		expect(await feed(ann)).toEqual([]);
		for (const [who, other] of [
			[ann, "Ben"],
			[ben, "Ann"],
		] as const) {
			for (const scope of ["global", "weekly", "friends"]) expect(await names(scope, who)).not.toContain(other);
			for (const scope of ["following", "followers", "suggested"]) {
				expect(await friends(scope, who)).not.toContain(other);
			}
		}
		const near = await call("GET", "/v1/sightings/nearby?lat=52&lng=21", ann.token);
		expect(near.body.sightings).toEqual([]);
		// Nobody else notices.
		expect((await names("global", cat)).sort()).toEqual(["Ann", "Ben", "Cat"]);
		// A blocked player can't follow back in.
		expect((await call("POST", `/v1/follows/${ann.id}`, ben.token)).status).toBe(404);
	});

	it("only the one who blocked can undo it, from their own list", async () => {
		const [ann, ben] = [await player("Ann", true), await player("Ben", true)];
		await block(ann, ben);
		expect(await friends("blocked", ann)).toEqual(["Ben"]);
		expect(await friends("blocked", ben)).toEqual([]);
		await call("DELETE", `/v1/blocks/${ann.id}`, ben.token);
		expect(await names("global", ben)).toEqual(["Ben"]);
		await call("DELETE", `/v1/blocks/${ben.id}`, ann.token);
		expect((await names("global", ann)).sort()).toEqual(["Ann", "Ben"]);
	});

	it("keeps one report per pair, with the name as it was", async () => {
		const [ann, ben] = [await player("Ann", true), await player("Ben", true)];
		const report = (reason: unknown, whom = ben.id) => call("POST", `/v1/reports/${whom}`, ann.token, { reason });
		expect((await report("other")).status).toBe(204);
		expect((await report("name")).status).toBe(204);
		expect((await report("because")).status).toBe(400);
		expect((await report("name", "player_Nobody")).status).toBe(404);
		expect((await report("name", ann.id)).status).toBe(400);
		const rows = await cf.env.DB.prepare("SELECT reported_id, reason, reported_name FROM reports").all();
		expect(rows.results).toEqual([{ reported_id: ben.id, reason: "name", reported_name: "Ben" }]);
	});

	it("a banned player can't write anything, but can still delete their account", async () => {
		const [ann, ben] = [await player("Ann", true), await player("Ben", true)];
		await cf.env.DB.prepare("INSERT INTO banned (user_id, at) VALUES (?, 0)").bind(ben.id).run();
		const profile = { displayName: "Ben", leaderboardVisible: true };
		expect((await call("POST", "/v1/profile", ben.token, profile)).status).toBe(403);
		expect((await catches(ben)).status).toBe(403);
		expect((await call("POST", `/v1/follows/${ann.id}`, ben.token)).status).toBe(403);
		expect((await call("DELETE", "/v1/account", ben.token)).status).toBe(204);
	});

	it("deleting an account also deletes its blocks and every report with its name", async () => {
		const [ann, ben] = [await player("Ann", true), await player("Ben", true)];
		await block(ann, ben);
		await call("POST", `/v1/reports/${ben.id}`, ann.token, { reason: "name" });
		await call("POST", `/v1/reports/${ann.id}`, ben.token, { reason: "name" });
		await call("DELETE", "/v1/account", ann.token);
		for (const table of ["blocks", "reports"]) {
			expect((await cf.env.DB.prepare(`SELECT * FROM ${table}`).all()).results).toEqual([]);
		}
	});

	it("a blocked player can't shake the block off by deleting their account and coming back", async () => {
		const [ann, ben] = [await player("Ann", true), await player("Ben", true)];
		await block(ann, ben);
		await call("DELETE", "/v1/account", ben.token);
		expect(await friends("blocked", ann)).toEqual([""]); // the name is theirs, and gone
		await player("Ben", true);
		expect(await names("global", ann)).toEqual(["Ann"]);
	});

	it("the list of blocked players shows only the name they had then", async () => {
		const [ann, ben] = [await player("Ann", true), await player("Ben", true)];
		await catches(ben);
		await block(ann, ben);
		await call("POST", "/v1/profile", ben.token, { displayName: "Benny", leaderboardVisible: true, country: "Spain" });
		expect((await call("GET", "/v1/friends?scope=blocked", ann.token)).body.entries).toEqual([
			{ userId: ben.id, displayName: "Ben", xp: 0, rank: null, rankDelta: null, rel: "none" },
		]);
	});

	it("nothing in the feed names a player who blocked, unfollowed or left", async () => {
		const [ann, ben] = [await player("Ann", true), await player("Ben", true)];
		await call("POST", `/v1/follows/${ann.id}`, ben.token);
		await block(ann, ben);
		await call("DELETE", `/v1/blocks/${ben.id}`, ann.token);
		expect(await feed(ann)).toEqual([]); // gone for good, not only hidden
		await call("POST", `/v1/follows/${ann.id}`, ben.token);
		await call("DELETE", `/v1/follows/${ann.id}`, ben.token);
		await call("DELETE", "/v1/account", ben.token);
		expect(await feed(ann)).toEqual([]);
	});
});
