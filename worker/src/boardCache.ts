/**
 * The shared boards in KV. KV is a cache with a daily quota, so a failed read, write or delete
 * must never fail the request that caused it: the cron rebuilds the boards every 5 minutes.
 */

/** The part of a KV namespace the boards use. */
export type BoardStore = {
	get(key: string, type: "json"): Promise<unknown>;
	put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
	delete(key: string): Promise<void>;
};

export type BoardScope = "global" | "weekly";

// New key names: the old `leaderboard:*` values had another shape and simply expire.
const boardKey = (scope: BoardScope) => `board:${scope}`;

const failed = (what: string) => () => console.warn(`[boards] ${what} failed`);

export async function readBoard<T>(kv: BoardStore, scope: BoardScope): Promise<T | null> {
	return ((await kv.get(boardKey(scope), "json").catch(failed("read"))) ?? null) as T | null;
}

export async function saveBoard(kv: BoardStore, scope: BoardScope, board: object): Promise<void> {
	await kv.put(boardKey(scope), JSON.stringify(board), { expirationTtl: 3600 }).catch(failed("write"));
}

/** Drop both boards after a change; the next read rebuilds them. */
export async function dropBoards(kv: BoardStore): Promise<void> {
	await Promise.all([kv.delete(boardKey("global")), kv.delete(boardKey("weekly"))]).catch(failed("delete"));
}
