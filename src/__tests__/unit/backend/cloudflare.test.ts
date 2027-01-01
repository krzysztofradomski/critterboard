import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cloudflareAdapter, resetBackendSession } from "@/backend/cloudflare";
import type { ContributionMeta } from "@/lib/contributions";

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;

describe("cloudflare adapter", () => {
	beforeEach(() => {
		process.env.EXPO_PUBLIC_BACKEND_URL = "https://api.test";
		resetBackendSession();
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("screens loading together share one login instead of each spending a rate-limited /v1/auth", async () => {
		const fetchMock = vi.fn(async (url: string) => (url.endsWith("/v1/auth") ? ok({ token: "t" }) : ok({ id: "u" })));
		globalThis.fetch = fetchMock as unknown as typeof fetch;
		await Promise.all([cloudflareAdapter.identity(), cloudflareAdapter.identity(), cloudflareAdapter.identity()]);
		expect(fetchMock.mock.calls.filter(([url]) => url.endsWith("/v1/auth"))).toHaveLength(1);
	});

	it("gives up on a request that never answers, as offline", async () => {
		vi.useFakeTimers();
		globalThis.fetch = vi.fn(
			(_url: string, init: RequestInit) =>
				// Hangs forever unless the caller aborts it.
				new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
		) as unknown as typeof fetch;
		const call = cloudflareAdapter.identity();
		const settled = expect(call).rejects.toMatchObject({ kind: "offline" });
		await vi.advanceTimersByTimeAsync(15_000);
		await settled;
	});
});

describe("what is sent to the server", () => {
	type Call = { url: string; method: string; auth: string | null; body: unknown };
	let calls: Call[];
	/** The answer to every request but the login; `token` numbers the logins. */
	let answer: (call: Call) => Response;
	let logins: number;

	beforeEach(() => {
		process.env.EXPO_PUBLIC_BACKEND_URL = "https://api.test/";
		resetBackendSession();
		calls = [];
		logins = 0;
		answer = () => Response.json({});
		vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
			if (url === "https://api.test/v1/auth") {
				logins += 1;
				return Response.json({ token: `t${logins}` });
			}
			const { body } = init;
			const call = {
				url: url.slice("https://api.test".length),
				method: init.method ?? "GET",
				auth: new Headers(init.headers).get("Authorization"),
				body: typeof body === "string" ? JSON.parse(body) : body,
			};
			calls.push(call);
			return answer(call);
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		delete process.env.EXPO_PUBLIC_BACKEND_URL;
	});

	const status = (code: number) => new Response("{}", { status: code });
	const profile = { displayName: "Ann", leaderboardVisible: true };

	it.each<[string, () => Promise<unknown>, string, string, unknown]>([
		["profile", () => cloudflareAdapter.syncProfile(profile), "POST", "/v1/profile", profile],
		[
			"catch",
			() => cloudflareAdapter.publishCatch({ bugId: "lady", at: 5 }),
			"POST",
			"/v1/catches",
			{ bugId: "lady", at: 5 },
		],
		[
			"older catches",
			() => cloudflareAdapter.publishCatches([{ bugId: "lady", at: 5 }]),
			"POST",
			"/v1/catches/batch",
			{ catches: [{ bugId: "lady", at: 5 }] },
		],
		["removing every place", () => cloudflareAdapter.clearLocations(), "DELETE", "/v1/catches/locations", undefined],
		[
			"removing one place",
			() => cloudflareAdapter.clearLocation("lady", 5),
			"POST",
			"/v1/catches/clear-location",
			{ bugId: "lady", at: 5 },
		],
		["deleting shared photos", () => cloudflareAdapter.deleteContributions(), "DELETE", "/v1/training/mine", undefined],
		["following", () => cloudflareAdapter.follow("a/b"), "POST", "/v1/follows/a%2Fb", undefined],
		["unfollowing", () => cloudflareAdapter.unfollow("ann"), "DELETE", "/v1/follows/ann", undefined],
		["blocking", () => cloudflareAdapter.block("a/b"), "POST", "/v1/blocks/a%2Fb", undefined],
		["unblocking", () => cloudflareAdapter.unblock("ann"), "DELETE", "/v1/blocks/ann", undefined],
		["reporting", () => cloudflareAdapter.report("ann", "name"), "POST", "/v1/reports/ann", { reason: "name" }],
	])("%s", async (_label, send, method, url, body) => {
		await send();
		expect(calls).toEqual([{ url, method, auth: "Bearer t1", body }]);
	});

	it("a page of a board, of friends or of the feed, from where the last one ended", async () => {
		await cloudflareAdapter.fetchLeaderboard("weekly", { cursor: "20", limit: 10 });
		await cloudflareAdapter.fetchFriends("followers", { cursor: "20", limit: 10 });
		await cloudflareAdapter.fetchFeed({ cursor: "20", limit: 10 });
		await cloudflareAdapter.fetchLeaderboard("global");
		await cloudflareAdapter.fetchFriends("following");
		await cloudflareAdapter.fetchFeed();
		expect(calls.map((c) => c.url)).toEqual([
			"/v1/leaderboard?scope=weekly&cursor=20&limit=10",
			"/v1/friends?scope=followers&cursor=20&limit=10",
			"/v1/feed?cursor=20&limit=10",
			"/v1/leaderboard?scope=global",
			"/v1/friends?scope=following",
			"/v1/feed",
		]);
	});

	it("only a rough place, to find sightings nearby", async () => {
		const sightings = [{ bugId: "lady", lat: 50, lng: 19, at: 5 }];
		answer = () => Response.json({ sightings });
		expect(await cloudflareAdapter.fetchNearbySightings(50.06143, 19.93658)).toEqual(sightings);
		expect(calls[0]!.url).toBe("/v1/sightings/nearby?lat=50.06&lng=19.94");
	});

	it("a login that has run out is renewed once, and the request sent again", async () => {
		answer = (call) => (call.auth === "Bearer t1" ? status(401) : Response.json({ count: 3 }));
		expect(await cloudflareAdapter.fetchContributionCount()).toBe(3);
		expect(calls.map((c) => c.auth)).toEqual(["Bearer t1", "Bearer t2"]);
		expect(cloudflareAdapter.ready()).toBe(true);
	});

	it("after the account is deleted, the next request logs in again", async () => {
		await cloudflareAdapter.deleteAccount();
		expect(cloudflareAdapter.ready()).toBe(false);
		await cloudflareAdapter.identity();
		expect(calls.map((c) => c.auth)).toEqual(["Bearer t1", "Bearer t2"]);
	});

	it.each([
		[429, "rate-limited"],
		[500, "unavailable"],
	])("HTTP %i is reported as %s", async (code, kind) => {
		answer = () => status(code);
		await expect(cloudflareAdapter.identity()).rejects.toMatchObject({ kind });
	});

	it.each([
		["too many logins", () => status(429), "rate-limited"],
		["a refused login", () => status(401), "unavailable"],
		["a login without connection", () => Promise.reject(new Error("offline")), "offline"],
	])("nothing else is sent after %s", async (_label, login, kind) => {
		const sent = vi.fn(async (_url: string) => login());
		vi.stubGlobal("fetch", sent);
		await expect(cloudflareAdapter.identity()).rejects.toMatchObject({ kind });
		expect(sent.mock.calls.map(([url]) => url)).toEqual(["https://api.test/v1/auth"]);
	});

	it.each([
		["no server address", ""],
		["a server without encryption, in a released app", "http://api.test"],
	])("nothing is sent with %s", async (_label, url) => {
		vi.stubEnv("NODE_ENV", "production");
		process.env.EXPO_PUBLIC_BACKEND_URL = url;
		await expect(cloudflareAdapter.identity()).rejects.toMatchObject({ kind: "unavailable" });
		vi.unstubAllEnvs();
		expect(logins).toBe(0);
	});

	describe("a photo for training", () => {
		const meta = { id: "c_1", bug_id: "lady" } as ContributionMeta; // the adapter only passes it on
		const upload = () => cloudflareAdapter.uploadContribution(meta, "file:///p.jpg");

		it("goes up as a form, with what it shows", async () => {
			answer = () => status(201);
			expect(await upload()).toBe(201);
			expect((calls[0]!.body as FormData).get("meta")).toBe(JSON.stringify(meta));
		});

		it.each([
			[409, 409],
			[429, 429],
			[503, 503],
		])("says when the server answers %i, so the queue can drop it or try later", async (code, result) => {
			answer = () => status(code);
			expect(await upload()).toBe(result);
		});

		it("says 0 when there was no answer", async () => {
			vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
			expect(await upload()).toBe(0);
		});
	});
});
