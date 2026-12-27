import { useCallback, useEffect, useState } from "react";

import { getPackData } from "@/data/regionPacks";
import { downloadMapPack, installedMapPack, mapDownloading, resolveMapUrl } from "@/map/mapPack";
import { useAppStore } from "@/store/useAppStore";

export type RegionMapState =
	| { kind: "no-region" }
	| { kind: "checking" }
	/** The region has no map to download (yet). */
	| { kind: "unavailable" }
	| { kind: "needs-download" }
	| { kind: "downloading"; pct: number }
	| { kind: "error" }
	| { kind: "ready"; fileUri: string };

/**
 * The offline map of the active region: on the device, downloadable, or not
 * available. The map is only shown in `ready`; every other state is a reason
 * (and sometimes an action) for the placeholder.
 */
export function useRegionMap(regionId: string | null): {
	state: RegionMapState;
	download: () => void;
} {
	const [state, setState] = useState<RegionMapState>({ kind: "checking" });
	// A pack refresh at boot (new version, new mapUrl) must re-run the check.
	const packVersion = useAppStore((st) => (regionId ? st.installedPackVersions[regionId] : undefined));
	// Bumped by download() so a retry re-runs the check.
	const [attempt, setAttempt] = useState(0);

	const download = useCallback(() => {
		if (!regionId) return;
		const pack = getPackData(regionId);
		if (!resolveMapUrl(pack)) return;
		setState({ kind: "downloading", pct: 0 });
		downloadMapPack(regionId, pack, (pct) => setState({ kind: "downloading", pct }))
			.then(() => setAttempt((n) => n + 1))
			.catch(() => setState({ kind: "error" }));
	}, [regionId]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` (a retry) and `packVersion` (a pack update) both mean: check for the map file again.
	useEffect(() => {
		if (!regionId) {
			setState({ kind: "no-region" });
			return;
		}
		let cancelled = false;
		setState({ kind: "checking" });
		void installedMapPack(regionId).then((fileUri) => {
			if (cancelled) return;
			if (fileUri) return setState({ kind: "ready", fileUri });
			// Already on its way (an install, or an earlier visit): show that download.
			if (mapDownloading(regionId)) return download();
			setState(resolveMapUrl(getPackData(regionId)) ? { kind: "needs-download" } : { kind: "unavailable" });
		});
		return () => {
			cancelled = true;
		};
	}, [regionId, attempt, packVersion, download]);

	return { state, download };
}
