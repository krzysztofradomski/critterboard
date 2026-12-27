import { afterEach, describe, expect, it, vi } from "vitest";

import { type BoardStore, dropBoards, readBoard, saveBoard } from "../../../../worker/src/boardCache";

afterEach(() => vi.restoreAllMocks());

function memory(): BoardStore {
	const kv = new Map<string, string>();
	return {
		get: async (key) => JSON.parse(kv.get(key) ?? "null"),
		put: async (key, value) => void kv.set(key, value),
		delete: async (key) => void kv.delete(key),
	};
}

describe("shared leaderboards in KV", () => {
	it("are kept per scope until something changes", async () => {
		const kv = memory();
		await saveBoard(kv, "global", { entries: [1] });
		expect(await readBoard(kv, "global")).toEqual({ entries: [1] });
		expect(await readBoard(kv, "weekly")).toBeNull();
		await dropBoards(kv);
		expect(await readBoard(kv, "global")).toBeNull();
	});

	it("a KV that refuses (daily quota used up) fails no request", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const quota = () => Promise.reject(new Error("KV daily limit exceeded"));
		const kv: BoardStore = { get: quota, put: quota, delete: quota };
		await expect(dropBoards(kv)).resolves.toBeUndefined();
		await expect(saveBoard(kv, "global", {})).resolves.toBeUndefined();
		expect(await readBoard(kv, "global")).toBeNull();
	});
});
