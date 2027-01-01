import * as FileSystem from "expo-file-system/legacy";
import { USE_NATIVE_VISION, useExecutorchClassifier } from "@/ai";
import { getModelPath, getPackData } from "@/data/regionPacks";
import { useAppStore } from "@/store/useAppStore";

/**
 * The species model of the active region: its .pte file on disk, and the label map from scientific names
 * to class indices. It stays dormant until a pack is installed.
 */
export function useScanModel(): ReturnType<typeof useExecutorchClassifier> {
	const region = useAppStore((s) => s.activeRegion);
	const labelMap = useAppStore((s) => s.activeLabelMap);
	return useExecutorchClassifier({
		modelSource: region && FileSystem.documentDirectory ? getModelPath(FileSystem.documentDirectory, region) : null,
		labelMap,
		places: region ? getPackData(region)?.places : undefined,
		preventLoad: !USE_NATIVE_VISION || !region,
	});
}
