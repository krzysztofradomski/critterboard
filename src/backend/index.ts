/**
 * Single switchboard for the backend adapter.
 *
 * Today the mock implementation resolves. Flip `USE_REMOTE_BACKEND`
 * (or back it with a feature-flag service later) to route every
 * adapter call at the Cloudflare Workers service once it ships.
 *
 * See `docs/modules/backend-adapter.md` for the full plan.
 */

import type { BackendAdapter } from "@/backend/adapter";
import { cloudflareAdapter } from "@/backend/cloudflare";
import { mockAdapter } from "@/backend/mock";

// Auto-activates when EXPO_PUBLIC_BACKEND_URL is set; can also be forced true.
const USE_REMOTE_BACKEND = !!process.env.EXPO_PUBLIC_BACKEND_URL?.trim();

export const backend: BackendAdapter = USE_REMOTE_BACKEND ? cloudflareAdapter : mockAdapter;

export type { BackendAdapter, PageOpts } from "@/backend/adapter";
export { bindMockIdentity } from "@/backend/mock";
export {
	BackendError,
	type FeedEvent,
	type FeedPage,
	type FriendNode,
	type FriendScope,
	type FriendsPage,
	type LeaderboardEntry,
	type LeaderboardPage,
	type LeaderboardScope,
	type ProfileSnapshot,
	type ReportReason,
	type Sighting,
	type UserId,
} from "@/backend/types";
