/**
 * Cloudflare backend adapter — real HTTP client.
 *
 * Exchanges the device-local `backendUserId` + `backendSecret` for a signed JWT on
 * first call (the id is public; the secret proves ownership), then sends every subsequent request with `Authorization: Bearer
 * <jwt>`. Token is cached in memory (warm across navigations, reset on
 * cold start — cheap because auth is one D1 upsert + JWT mint).
 *
 * Base URL is read from `EXPO_PUBLIC_BACKEND_URL`. Flip
 * `USE_REMOTE_BACKEND` in `src/backend/index.ts` once the Worker is
 * deployed (or it auto-flips when the env var is set — see index.ts).
 *
 * See `worker/` for the Cloudflare Workers service that answers these
 * calls, and `docs/decisions/002-backend-adapter-seam.md` for the ADR.
 */

import type { BackendAdapter, PageOpts } from "@/backend/adapter";
import {
	BackendError,
	type BackendUser,
	type FeedPage,
	type FriendScope,
	type FriendsPage,
	type LeaderboardPage,
	type LeaderboardScope,
	type ProfileSnapshot,
	type PublishCatchInput,
	type ReportReason,
	type Sighting,
	type UserId,
} from "@/backend/types";
import { useAppStore } from "@/store/useAppStore";

// ──────────────────────────────────────────────────────────────────────────
// Base URL
// ──────────────────────────────────────────────────────────────────────────

function getBaseUrl(): string {
	const url = (process.env.EXPO_PUBLIC_BACKEND_URL ?? "").replace(/\/$/, "");
	if (!url) {
		throw new BackendError(
			"unavailable",
			"EXPO_PUBLIC_BACKEND_URL is not set. " + "Deploy the Worker, set the env var, and the adapter auto-activates.",
		);
	}
	if (process.env.NODE_ENV === "production" && !url.startsWith("https://")) {
		throw new BackendError("unavailable", "EXPO_PUBLIC_BACKEND_URL must use HTTPS in production builds.");
	}
	return url;
}

// ──────────────────────────────────────────────────────────────────────────
// In-memory JWT cache
// ──────────────────────────────────────────────────────────────────────────

let cachedToken: string | null = null;
let adapterReady = false;
/** The login in flight, shared by every call that needs a token meanwhile. */
let loginInFlight: Promise<string> | null = null;

/** Forget the cached login (after the device's identity changed). */
export function resetBackendSession(): void {
	cachedToken = null;
	adapterReady = false;
	loginInFlight = null;
}

/** A request with no answer after this is treated as offline instead of hanging a sync forever. */
const REQUEST_TIMEOUT_MS = 15_000;

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
	const abort = new AbortController();
	const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
	try {
		return await fetch(url, { ...init, signal: abort.signal });
	} finally {
		clearTimeout(timer);
	}
}

/** One login at a time: screens that load together share it rather than each spending a rate-limited /v1/auth. */
function login(): Promise<string> {
	if (!loginInFlight) {
		const { backendUserId, backendSecret } = useAppStore.getState();
		loginInFlight = fetchToken(backendUserId, backendSecret).finally(() => {
			loginInFlight = null;
		});
	}
	return loginInFlight;
}

async function fetchToken(userId: string, secret: string): Promise<string> {
	const base = getBaseUrl();
	let resp: Response;
	try {
		resp = await fetchWithTimeout(`${base}/v1/auth`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ userId, secret }),
		});
	} catch {
		throw new BackendError("offline", "Network request failed during auth");
	}
	if (resp.status === 429) throw new BackendError("rate-limited", "Auth rate-limited");
	if (!resp.ok) throw new BackendError("unavailable", `Auth failed: HTTP ${resp.status}`);
	const data = (await resp.json()) as { token: string };
	return data.token;
}

// ──────────────────────────────────────────────────────────────────────────
// Authenticated fetch
// ──────────────────────────────────────────────────────────────────────────

async function authedFetch(path: string, init?: RequestInit): Promise<Response> {
	const base = getBaseUrl();

	if (!cachedToken) {
		cachedToken = await login();
		adapterReady = true;
	}

	const doRequest = async (token: string): Promise<Response> => {
		let resp: Response;
		try {
			resp = await fetchWithTimeout(`${base}${path}`, {
				...init,
				headers: {
					// Multipart bodies set their own Content-Type (with the boundary).
					...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
					...(init?.headers as Record<string, string> | undefined),
					Authorization: `Bearer ${token}`,
				},
			});
		} catch {
			throw new BackendError("offline", "Network request failed");
		}
		return resp;
	};

	let resp = await doRequest(cachedToken);

	// Re-auth on 401 (expired / invalidated token).
	if (resp.status === 401) {
		cachedToken = null;
		adapterReady = false;
		cachedToken = await login();
		adapterReady = true;
		resp = await doRequest(cachedToken);
	}

	if (resp.status === 429) throw new BackendError("rate-limited", "Rate limit exceeded");
	if (!resp.ok) throw new BackendError("unavailable", `HTTP ${resp.status}`);
	return resp;
}

// ──────────────────────────────────────────────────────────────────────────
// Adapter
// ──────────────────────────────────────────────────────────────────────────

export const cloudflareAdapter: BackendAdapter = {
	async identity(): Promise<BackendUser> {
		const resp = await authedFetch("/v1/identity");
		return (await resp.json()) as BackendUser;
	},

	async syncProfile(snapshot: ProfileSnapshot): Promise<void> {
		await authedFetch("/v1/profile", {
			method: "POST",
			body: JSON.stringify(snapshot),
		});
	},

	async publishCatch(input: PublishCatchInput): Promise<void> {
		await authedFetch("/v1/catches", {
			method: "POST",
			body: JSON.stringify(input),
		});
	},

	async publishCatches(catches: PublishCatchInput[]): Promise<void> {
		await authedFetch("/v1/catches/batch", {
			method: "POST",
			body: JSON.stringify({ catches }),
		});
	},

	async clearLocations(): Promise<void> {
		await authedFetch("/v1/catches/locations", { method: "DELETE" });
	},

	async clearLocation(bugId, at): Promise<void> {
		await authedFetch("/v1/catches/clear-location", { method: "POST", body: JSON.stringify({ bugId, at }) });
	},

	async uploadContribution(meta, photoUri) {
		const form = new FormData();
		form.append("meta", JSON.stringify(meta));
		// React Native's FormData takes a file as { uri, name, type }.
		form.append("photo", { uri: photoUri, name: `${meta.id}.jpg`, type: "image/jpeg" } as unknown as Blob);
		try {
			return (await authedFetch("/v1/training", { method: "POST", body: form })).status;
		} catch (e) {
			if (e instanceof BackendError) {
				if (e.kind === "offline") return 0;
				if (e.kind === "rate-limited") return 429;
				const m = /HTTP (\d+)/.exec(e.message);
				return m ? Number(m[1]) : 0;
			}
			return 0;
		}
	},

	async fetchContributionCount() {
		const resp = await authedFetch("/v1/training/mine");
		return ((await resp.json()) as { count: number }).count;
	},

	async deleteContributions() {
		await authedFetch("/v1/training/mine", { method: "DELETE" });
	},

	async deleteAccount(): Promise<void> {
		await authedFetch("/v1/account", { method: "DELETE" });
		cachedToken = null; // the account is gone; the next call would register a fresh one
		adapterReady = false;
	},

	async fetchNearbySightings(lat: number, lng: number): Promise<Sighting[]> {
		// "Nearest 100" doesn't need the exact spot: the server only ever sees it to ~1 km.
		const params = new URLSearchParams({ lat: lat.toFixed(2), lng: lng.toFixed(2) });
		const resp = await authedFetch(`/v1/sightings/nearby?${params}`);
		return ((await resp.json()) as { sightings: Sighting[] }).sightings;
	},

	async fetchLeaderboard(scope: LeaderboardScope, opts?: PageOpts): Promise<LeaderboardPage> {
		const params = new URLSearchParams({ scope });
		if (opts?.cursor) params.set("cursor", opts.cursor);
		if (opts?.limit != null) params.set("limit", String(opts.limit));
		const resp = await authedFetch(`/v1/leaderboard?${params}`);
		return (await resp.json()) as LeaderboardPage;
	},

	async fetchFriends(scope: FriendScope, opts?: PageOpts): Promise<FriendsPage> {
		const params = new URLSearchParams({ scope });
		if (opts?.cursor) params.set("cursor", opts.cursor);
		if (opts?.limit != null) params.set("limit", String(opts.limit));
		const resp = await authedFetch(`/v1/friends?${params}`);
		return (await resp.json()) as FriendsPage;
	},

	async fetchFeed(opts?: PageOpts): Promise<FeedPage> {
		const params = new URLSearchParams();
		if (opts?.cursor) params.set("cursor", opts.cursor);
		if (opts?.limit != null) params.set("limit", String(opts.limit));
		const query = params.toString();
		const resp = await authedFetch(`/v1/feed${query ? `?${query}` : ""}`);
		return (await resp.json()) as FeedPage;
	},

	async follow(userId: UserId): Promise<void> {
		await authedFetch(`/v1/follows/${encodeURIComponent(userId)}`, { method: "POST" });
	},

	async unfollow(userId: UserId): Promise<void> {
		await authedFetch(`/v1/follows/${encodeURIComponent(userId)}`, { method: "DELETE" });
	},

	async block(userId: UserId): Promise<void> {
		await authedFetch(`/v1/blocks/${encodeURIComponent(userId)}`, { method: "POST" });
	},

	async unblock(userId: UserId): Promise<void> {
		await authedFetch(`/v1/blocks/${encodeURIComponent(userId)}`, { method: "DELETE" });
	},

	async report(userId: UserId, reason: ReportReason): Promise<void> {
		await authedFetch(`/v1/reports/${encodeURIComponent(userId)}`, {
			method: "POST",
			body: JSON.stringify({ reason }),
		});
	},

	ready(): boolean {
		return adapterReady;
	},
};
