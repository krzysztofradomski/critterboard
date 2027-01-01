/**
 * Backend adapter seam.
 *
 * One interface, two implementations behind it:
 *
 *  1. `mockAdapter` — today's default. In-process, synthesized from
 *     the existing static seeds (`src/data/leaderboard.ts`,
 *     `src/data/personProfiles.ts`) plus a deterministic peer-activity
 *     ticker so the social feed has fresh content on every fetch.
 *
 *  2. `cloudflareAdapter` — placeholder. Will wrap a Cloudflare
 *     Workers + D1/Durable Objects service. Throws on every call today;
 *     flip `USE_REMOTE_BACKEND` in `src/backend/index.ts` once the
 *     service is reachable.
 *
 * The TS surface is identical. Swap is one line in `index.ts`.
 *
 * Every method:
 *
 *  - Is `async`. Even the mock awaits a tiny artificial delay so the
 *    loading states in the hooks layer have time to render.
 *  - Throws `BackendError` (never a raw `Error`) so the hook layer can
 *    classify failures (`offline` / `unavailable` / `rate-limited`).
 *  - Is idempotent where the wire shape allows (follow/unfollow are
 *    safe to call when already in/out of state).
 */

import type {
	BackendUser,
	FeedPage,
	FriendScope,
	FriendsPage,
	LeaderboardPage,
	LeaderboardScope,
	ProfileSnapshot,
	PublishCatchInput,
	ReportReason,
	Sighting,
	UserId,
} from "@/backend/types";
import type { ContributionMeta } from "@/lib/contributions";

/** Cursor + limit pagination opts. Both fields optional. */
export type PageOpts = {
	/** Opaque cursor from a previous `nextCursor`. Omit for first page. */
	cursor?: string;
	/** Soft cap on entries. Adapters may return fewer. Default 20. */
	limit?: number;
};

export interface BackendAdapter {
	/**
	 * Resolve the caller's stable identity. The mock derives it from the
	 * persisted `backendUserId` slice; the real adapter exchanges the
	 * device-local id for a server-issued record on first call.
	 */
	identity(): Promise<BackendUser>;

	/**
	 * Push a profile snapshot to the server. Safe to call on every
	 * change — adapters are responsible for debouncing/coalescing.
	 */
	syncProfile(snapshot: ProfileSnapshot): Promise<void>;

	/**
	 * Record a catch on the server. Server computes XP, fans out feed
	 * events to followers, and refreshes leaderboard rank. UI doesn't
	 * await fan-out — fire-and-forget after the local write.
	 */
	publishCatch(input: PublishCatchInput): Promise<void>;

	/**
	 * Upload up to 100 earlier catches. Idempotent (a catch is keyed by species + time) and
	 * silent: followers are not notified about old catches.
	 */
	publishCatches(catches: PublishCatchInput[]): Promise<void>;

	/** Remove the stored coordinates of every catch this user uploaded. */
	clearLocations(): Promise<void>;

	/** Remove the stored coordinates of one catch. */
	clearLocation(bugId: string, at: number): Promise<void>;

	/** Delete this user and everything stored for them (profile, catches, follows, feed). */
	deleteAccount(): Promise<void>;

	/**
	 * Share one labelled photo for training (CC BY 4.0). Resolves to the HTTP status, 0 when
	 * there was no answer, so the upload queue can tell retry from drop.
	 */
	uploadContribution(meta: ContributionMeta, photoUri: string): Promise<number>;

	/** How many photos this user has shared for training. */
	fetchContributionCount(): Promise<number>;

	/** Delete every photo this user shared for training. */
	deleteContributions(): Promise<void>;

	/**
	 * Up to ~100 other players' shared catches nearest to a point, from the last 12 months
	 * (anonymous: species, spot, date). The point is rounded to ~1 km before it is sent.
	 */
	fetchNearbySightings(lat: number, lng: number): Promise<Sighting[]>;

	/**
	 * Fetch one page of a leaderboard scope. `'friends'` is computed
	 * server-side against the caller's follow set.
	 */
	fetchLeaderboard(scope: LeaderboardScope, opts?: PageOpts): Promise<LeaderboardPage>;

	/** Fetch one page of the friend graph for the requested scope. */
	fetchFriends(scope: FriendScope, opts?: PageOpts): Promise<FriendsPage>;

	/**
	 * Fetch one page of the social feed (events from other users). The
	 * mock returns a deterministic mix of follow-graph events; the real
	 * adapter returns whatever the server's feed ranker decides.
	 */
	fetchFeed(opts?: PageOpts): Promise<FeedPage>;

	/** Follow a user. Idempotent. */
	follow(userId: UserId): Promise<void>;

	/** Unfollow a user. Idempotent. */
	unfollow(userId: UserId): Promise<void>;

	/** From now on the two don't see each other anywhere, and neither follows the other. Idempotent. */
	block(userId: UserId): Promise<void>;

	/** Undo one's own block. Idempotent. */
	unblock(userId: UserId): Promise<void>;

	/** Report a player to the developer. */
	report(userId: UserId, reason: ReportReason): Promise<void>;

	/**
	 * `true` once the adapter is warm and reachable. The mock is always
	 * ready; the real adapter returns `false` until the first successful
	 * `identity()` round-trip.
	 */
	ready(): boolean;
}
