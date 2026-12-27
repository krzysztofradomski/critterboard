import * as FileSystem from "expo-file-system/legacy";
import { beforeEach, describe, expect, it, vi } from "vitest";

// path → contents; a download writes `net.body` with `net.status`, or resolves undefined when cancelled.
const fs = vi.hoisted(() => ({
	files: new Map<string, string>(),
	net: { body: "MODEL", status: 200 as number | null },
	/** Set to keep a download waiting until it is paused. */
	hold: false,
	report: (_written: number, _expected: number) => {},
}));

vi.mock("expo-file-system/legacy", () => ({
	createDownloadResumable: vi.fn(
		(
			_url: string,
			path: string,
			_opts: object,
			onProgress: (p: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => void,
		) => {
			let pause = () => {};
			const paused = new Promise<void>((resolve) => {
				pause = resolve;
			});
			fs.report = (written, expected) =>
				onProgress({ totalBytesWritten: written, totalBytesExpectedToWrite: expected });
			return {
				downloadAsync: vi.fn(async () => {
					if (fs.hold) {
						await paused;
						return undefined;
					}
					if (fs.net.status === null) return undefined;
					fs.files.set(path, fs.net.body);
					return { status: fs.net.status };
				}),
				pauseAsync: vi.fn(async () => pause()),
			};
		},
	),
	getInfoAsync: vi.fn(async (p: string, o?: { md5?: boolean }) => {
		const body = fs.files.get(p);
		if (body === undefined) return { exists: false };
		return { exists: true, size: body.length, ...(o?.md5 ? { md5: `md5(${body})` } : {}) };
	}),
	deleteAsync: vi.fn(async (p: string) => void fs.files.delete(p)),
	moveAsync: vi.fn(async ({ from, to }: { from: string; to: string }) => {
		fs.files.set(to, fs.files.get(from)!);
		fs.files.delete(from);
	}),
}));

import { cancelDownloads, downloadFile, isDownloading } from "@/lib/download";

const DEST = "file:///docs/model.pte";
const URL = "https://example.com/model.pte";

describe("downloadFile", () => {
	beforeEach(() => {
		fs.files.clear();
		fs.files.set(DEST, "OLD");
		fs.net = { body: "MODEL", status: 200 };
		fs.hold = false;
	});

	it("replaces the file once the download checks out", async () => {
		await downloadFile(URL, DEST, { expect: { bytes: 5, md5: "MD5(MODEL)" } });
		expect(fs.files.get(DEST)).toBe("MODEL");
		expect(fs.files.has(`${DEST}.part`)).toBe(false);
	});

	it.each([
		["an error page (HTTP 404)", () => (fs.net.status = 404), {}],
		["a cancelled download", () => (fs.net.status = null), {}],
		["a truncated file", () => (fs.net.body = "MOD"), { expect: { bytes: 5 } }],
		["a corrupted file", () => (fs.net.body = "MODEX"), { expect: { md5: "md5(MODEL)" } }],
		["a file that fails the format check", () => undefined, { verify: async () => false }],
	])("keeps the old file and drops the part on %s", async (_label, arrange, opts) => {
		arrange();
		await expect(downloadFile(URL, DEST, opts)).rejects.toThrow();
		expect(fs.files.get(DEST)).toBe("OLD");
		expect(fs.files.has(`${DEST}.part`)).toBe(false);
	});

	it("refuses plain HTTP outside development", async () => {
		await expect(downloadFile("http://example.com/model.pte", DEST)).rejects.toThrow(/HTTPS/);
		expect(fs.files.get(DEST)).toBe("OLD");
	});

	it("shares one download between callers asking for the same file", async () => {
		const starts = vi.mocked(FileSystem.createDownloadResumable).mock.calls.length;
		await Promise.all([downloadFile(URL, DEST), downloadFile(URL, DEST)]);
		expect(vi.mocked(FileSystem.createDownloadResumable).mock.calls.length - starts).toBe(1);
		expect(fs.files.get(DEST)).toBe("MODEL");
	});

	it("runs a different version of the file after the one under way, never beside it", async () => {
		await Promise.all([downloadFile(URL, DEST), downloadFile(`${URL}?v2`, DEST)]);
		expect(vi.mocked(FileSystem.createDownloadResumable).mock.lastCall?.[0]).toBe(`${URL}?v2`);
		expect(fs.files.get(DEST)).toBe("MODEL");
		expect(fs.files.has(`${DEST}.part`)).toBe(false);
	});

	it("tells everyone waiting for the file how far it is, once the size is known", async () => {
		fs.hold = true;
		const [first, second] = [vi.fn(), vi.fn()];
		const jobs = [downloadFile(URL, DEST, { onProgress: first }), downloadFile(URL, DEST, { onProgress: second })];
		fs.report(10, -1); // the server didn't say how big it is
		expect(first).not.toHaveBeenCalled();
		fs.report(1, 3);
		expect(first).toHaveBeenCalledExactlyOnceWith(33);
		expect(second).toHaveBeenCalledExactlyOnceWith(33);
		await cancelDownloads(DEST);
		await Promise.allSettled(jobs);
	});

	it.each([
		["the file", DEST],
		["its folder", "file:///docs/"],
	])("deleting %s stops its download and leaves nothing half written", async (_label, path) => {
		fs.hold = true;
		const job = downloadFile(URL, DEST);
		const failed = expect(job).rejects.toThrow("cancelled");
		expect(isDownloading(DEST)).toBe(true);
		await cancelDownloads("file:///docs/other.pte"); // someone else's file
		expect(isDownloading(DEST)).toBe(true);
		await cancelDownloads(path);
		await failed;
		expect(isDownloading(DEST)).toBe(false);
		expect(fs.files.has(`${DEST}.part`)).toBe(false);
	});
});
