import path from "node:path";
import { defineConfig } from "vitest/config";

/** The code most players and requests go through. Each file must stay above 75% on its own. */
const hotPaths = [
	// Starting the app: the saved state, then the first screen.
	"App.tsx",
	"src/navigation/Router.tsx",
	"src/store/useAppStore.ts",
	// A scan and what comes of it.
	"src/screens/Scan.tsx",
	"src/ai/useLiveGuess.ts",
	"src/ai/scanCrops.ts",
	"src/ai/scanClassifier.ts",
	"src/ai/executorchVision.ts",
	"src/lib/scanOutcome.ts",
	"src/lib/widerAnswer.ts",
	"src/lib/scanTap.ts",
	"src/screens/Result.tsx",
	// Adding a catch and deleting it.
	"src/lib/useAddCatch.ts",
	"src/lib/photos.ts",
	// Installing and updating a region pack.
	"src/data/regionPacks.ts",
	"src/data/bugIcons.ts",
	"src/lib/download.ts",
	"src/map/mapPack.ts",
	// Going online: the phone's side, then the server's.
	"src/backend/hooks.ts",
	"src/backend/sync.ts",
	"src/backend/cloudflare.ts",
	"worker/src/index.ts",
	"worker/src/boardCache.ts",
	"worker/src/training.ts",
];

const minimum = { lines: 75, functions: 75, branches: 75, perFile: true };

export default defineConfig({
	define: {
		__DEV__: "false",
	},
	test: {
		globals: true,
		environment: "node",
		setupFiles: ["./src/__tests__/setup.ts"],
		coverage: {
			provider: "v8",
			include: hotPaths,
			thresholds: Object.fromEntries(hotPaths.map((file) => [file, minimum])),
		},
	},
	resolve: {
		alias: {
			// Metro picks .native or .web by platform; tests take the web one, which does nothing.
			"@/lib/initExecutorch": path.resolve(__dirname, "src/lib/initExecutorch.web.ts"),
			"@": path.resolve(__dirname, "src"),
		},
	},
});
