import { readFileSync } from "node:fs";
import { DatabaseSync, type SqlValue } from "node:sqlite";

/**
 * The Cloudflare services the API uses, in memory: a real SQLite database with the real schema, and
 * maps for the rest. `npm run smoke` in worker/ checks the API on Cloudflare's own runtime; this lets
 * its code be measured with the app's tests.
 */
type Statement = { bind: (...values: SqlValue[]) => Statement; run: () => Promise<{ meta: { changes: number } }> };
type Inbox = { fetch: (request: Request) => Promise<Response> };
export type Api = {
	default: {
		fetch: (request: Request, env: object) => Promise<Response>;
		scheduled: (event: null, env: object, ctx: null) => Promise<void>;
	};
	FeedInbox: new (state: object) => Inbox;
};

function d1() {
	const db = new DatabaseSync(":memory:");
	db.exec(readFileSync("worker/schema.sql", "utf8"));
	const prepare = (sql: string, values: SqlValue[] = []) => {
		const query = db.prepare(sql);
		return {
			bind: (...bound: SqlValue[]) => prepare(sql, bound),
			all: async () => ({ results: query.all(...values) }),
			first: async () => query.all(...values)[0] ?? null,
			run: async () => ({ meta: { changes: query.run(...values).changes } }),
		};
	};
	return {
		prepare,
		batch: async (statements: Statement[]) => {
			for (const s of statements) await s.run();
		},
	};
}

export function cloudflare(api: Api) {
	const boards = new Map<string, string>();
	const photos = new Map<string, Uint8Array>();
	const inboxes = new Map<string, Inbox>();
	const limits = { login: true, calls: true };

	const inbox = (user: string): Inbox => {
		const kept = new Map<string, unknown>();
		const storage = {
			get: async (key: string) => structuredClone(kept.get(key)),
			put: async (key: string, value: unknown) => void kept.set(key, structuredClone(value)),
			deleteAll: async () => kept.clear(),
		};
		const made = inboxes.get(user) ?? new api.FeedInbox({ storage });
		inboxes.set(user, made);
		return made;
	};

	return {
		/** Set one to false: that rate limit is used up. */
		limits,
		boards,
		photos,
		env: {
			DB: d1(),
			LEADERBOARD: {
				get: async (key: string) => JSON.parse(boards.get(key) ?? "null"),
				put: async (key: string, value: string) => void boards.set(key, value),
				delete: async (key: string) => void boards.delete(key),
			},
			FEED_INBOX: {
				idFromName: (user: string) => user,
				get: (user: string) => ({
					fetch: (url: string, init?: RequestInit) => inbox(user).fetch(new Request(url, init)),
				}),
			},
			TRAINING: {
				put: async (key: string, bytes: Uint8Array) => void photos.set(key, bytes),
				get: async (key: string) => (photos.has(key) ? { body: photos.get(key) } : null),
				delete: async (keys: string | string[]) => {
					for (const key of [keys].flat()) photos.delete(key);
				},
			},
			AUTH_LIMITER: { limit: async () => ({ success: limits.login }) },
			API_LIMITER: { limit: async () => ({ success: limits.calls }) },
			JWT_SECRET: "test-only",
			TRAINING_ADMIN_TOKEN: "test-admin",
			TRAINING_DAILY_CAP: "2",
		},
	};
}
