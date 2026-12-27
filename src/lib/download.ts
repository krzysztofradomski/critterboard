import * as FileSystem from "expo-file-system/legacy";

/** What a downloaded file must be, as pinned in the pack JSON (or in code for the chat model). */
type Expected = { bytes?: number; md5?: string };

export type DownloadOpts = {
	expect?: Expected;
	/** Format check on the finished file (e.g. a complete PMTiles archive). */
	verify?: (path: string) => Promise<boolean>;
	onProgress?: (pct: number) => void;
};

type Running = {
	url: string;
	done: Promise<void>;
	progress: Set<(pct: number) => void>;
	cancel: () => void;
};

/** Downloads under way, by destination: two of them would write the same `.part` file. */
const running = new Map<string, Running>();

/** Is a download to this file under way? */
export function isDownloading(dest: string): boolean {
	return running.has(dest);
}

/** Cancel the downloads into a file or folder (its path ends in "/") that is being deleted. */
export async function cancelDownloads(path: string): Promise<void> {
	const jobs = [...running].filter(([dest]) => dest === path || (path.endsWith("/") && dest.startsWith(path)));
	for (const [, job] of jobs) job.cancel();
	await Promise.allSettled(jobs.map(([, job]) => job.done));
}

/**
 * Download to `dest` without ever leaving a bad file there. The bytes go to `dest.part`,
 * which must answer 2xx, match the expected size and MD5 and pass `verify`; only then does
 * it replace `dest`. A failed, cancelled or interrupted download throws and leaves whatever
 * `dest` held before (a working model stays working). Asking for a file that is already on its
 * way joins that download.
 *
 * ponytail: MD5 because it is the only digest expo-file-system computes natively; SHA-256
 * would mean reading 100 MB–3 GB into JS. It catches corruption and truncation. Tampering is
 * covered by HTTPS plus URLs that can't change under us (a pinned Hugging Face commit, our
 * own repo for packs). Move to SHA-256 if a native streaming digest becomes available.
 */
export async function downloadFile(url: string, dest: string, opts: DownloadOpts = {}): Promise<void> {
	if (!url.startsWith("https://") && !__DEV__) throw new Error(`Refusing a non-HTTPS download: ${url}`);
	for (let job = running.get(dest); job; job = running.get(dest)) {
		if (job.url === url) {
			if (opts.onProgress) job.progress.add(opts.onProgress);
			return job.done;
		}
		await job.done.catch(() => undefined); // an older version of the file: let it finish first
	}
	const progress = new Set(opts.onProgress ? [opts.onProgress] : []);
	let cancelled = false;
	const dl = FileSystem.createDownloadResumable(
		url,
		`${dest}.part`,
		{},
		({ totalBytesWritten, totalBytesExpectedToWrite }) => {
			if (totalBytesExpectedToWrite > 0)
				for (const report of progress) report(Math.floor((totalBytesWritten / totalBytesExpectedToWrite) * 100));
		},
	);
	const done = fetchChecked(dl, dest, opts, () => cancelled).finally(() => running.delete(dest));
	running.set(dest, {
		url,
		done,
		progress,
		cancel: () => {
			cancelled = true;
			void dl.pauseAsync().catch(() => undefined);
		},
	});
	return done;
}

async function fetchChecked(
	dl: FileSystem.DownloadResumable,
	dest: string,
	opts: DownloadOpts,
	isCancelled: () => boolean,
): Promise<void> {
	const part = `${dest}.part`;
	try {
		const res = await dl.downloadAsync();
		if (!res) throw new Error("Download cancelled");
		if (res.status < 200 || res.status >= 300) throw new Error(`Download failed (HTTP ${res.status})`);
		const { bytes, md5 } = opts.expect ?? {};
		const info = await FileSystem.getInfoAsync(part, { md5: !!md5 });
		if (!info.exists) throw new Error("Download produced no file");
		if (bytes !== undefined && info.size !== bytes)
			throw new Error(`Download is ${info.size} bytes, expected ${bytes}`);
		if (md5 && info.md5?.toLowerCase() !== md5.toLowerCase()) throw new Error("Download checksum mismatch");
		if (opts.verify && !(await opts.verify(part))) throw new Error("Downloaded file is not valid");
		if (isCancelled()) throw new Error("Download cancelled");
	} catch (e) {
		await FileSystem.deleteAsync(part, { idempotent: true }).catch(() => undefined);
		throw e;
	}
	await FileSystem.deleteAsync(dest, { idempotent: true });
	await FileSystem.moveAsync({ from: part, to: dest });
}
