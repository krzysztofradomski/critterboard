import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import "@/lib/initExecutorch";
import * as FileSystem from "expo-file-system/legacy";
import { AppState, StyleSheet, View } from "react-native";
import { removeOldChatModels } from "@/ai/appleChat";
import { useBackendIdentityBridge, useSyncProfile, useTrainingUploader } from "@/backend/hooks";
import { settleOwedCleanups, syncCatches } from "@/backend/sync";
import { Toast } from "@/components/Toast";
import { hydrateInstalledPacks, syncInstalledPacks } from "@/data/regionPacks";
import { hydrateCachedPacks, isKnownLang, syncRemotePacks } from "@/i18n";
import { setAnalyticsEnabled, track } from "@/lib/analytics";
import { syncStreakNudge } from "@/lib/notify";
import { sweepPhotos } from "@/lib/photos";
import { Router } from "@/navigation/Router";
import { flushPersistedState, useAppStore } from "@/store/useAppStore";
import { PB } from "@/tokens/pb";

export default function App() {
	const catchLog = useAppStore((s) => s.catchLog);
	const persona = useAppStore((s) => s.persona);
	const language = useAppStore((s) => s.language);
	const hydrated = useAppStore((s) => s.hydrated);
	const analyticsOn = useAppStore((s) => s.profile.networkOn && s.profile.analyticsOn);
	const screen = useAppStore((s) => s.stack[s.stack.length - 1]!.name);
	const hasOnboarded = useAppStore((s) => s.hasOnboarded);
	const setLanguage = useAppStore((s) => s.setLanguage);
	const installedRegions = useAppStore((s) => s.installedRegions);
	const installedPackVersions = useAppStore((s) => s.installedPackVersions);
	const installRegion = useAppStore((s) => s.installRegion);

	// Keep the mock adapter's self-view in sync with live store state.
	useBackendIdentityBridge();
	useTrainingUploader();
	// Push profile changes (name, leaderboard visibility, location share)
	// to the Cloudflare Worker whenever they change. Gated on networkOn.
	useSyncProfile();

	// Catches that missed the server (offline, killed app) go up as soon as Network is on.
	const networkOn = useAppStore((s) => s.profile.networkOn);
	useEffect(() => {
		if (networkOn) void syncCatches();
	}, [networkOn]);

	// Store writes are batched (see useAppStore): save the latest state before the OS may kill us.
	useEffect(() => {
		const sub = AppState.addEventListener("change", (next) => {
			if (next !== "active") void flushPersistedState();
		});
		return () => sub.remove();
	}, []);

	// A hide or location removal that failed offline is owed: retry it once per launch.
	useEffect(() => {
		void settleOwedCleanups();
	}, []);

	// Photos no catch refers to (an earlier version could leave some behind) are deleted at launch.
	useEffect(() => {
		if (!hydrated) return;
		const s = useAppStore.getState();
		const inUse = [...s.catchLog, ...s.activityLog].flatMap((e) => ("photoUri" in e && e.photoUri ? [e.photoUri] : []));
		void sweepPhotos(inUse);
	}, [hydrated]);

	// Chat now runs on Apple Intelligence: free the space an earlier build's chat model took.
	useEffect(() => {
		void removeOldChatModels();
	}, []);

	// On first launch, seed the language from the device locale so users
	// with a supported language don't have to visit Settings manually.
	// Only runs before onboarding; after that the user's explicit choice wins.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once, on first launch: guess the language from the phone's locale before onboarding.
	useEffect(() => {
		if (hasOnboarded) return;
		try {
			const locale = Intl.DateTimeFormat().resolvedOptions().locale; // e.g. "de-DE"
			const tag = locale.split("-")[0]?.toLowerCase(); // "de"
			if (tag && isKnownLang(tag)) setLanguage(tag);
		} catch {
			// Intl unavailable — keep the default English.
		}
	}, []);

	// Merge each installed region pack's species into the in-memory bug
	// registry so findBug() covers all downloaded packs after every cold
	// launch. Runs again after store rehydration (installedRegions dependency)
	// in case the store wasn't ready on the first render.
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-runs when the installed regions change; the versions are read fresh on each run and the store actions never change.
	useEffect(() => {
		if (installedRegions.length === 0) return;
		// Replay cached packs immediately (cheap, offline), then opportunistically
		// refresh any whose manifest version is newer — same pattern as the
		// translation packs below. A bumped pack/model in packs/manifest.json thus
		// reaches installed clients on the next launch without a reinstall.
		void hydrateInstalledPacks(installedRegions, FileSystem.documentDirectory).then(() =>
			syncInstalledPacks({
				installedIds: installedRegions,
				installedVersions: installedPackVersions,
				documentDirectory: FileSystem.documentDirectory,
				onUpdated: ({ id, pack }) => installRegion(id, pack.labelMap, pack.version),
			}),
		);
		// installedRegions is the trigger; the rest are stable store refs.
	}, [installedRegions]);

	// Replay any cached remote translation packs before first paint
	// (cheap — AsyncStorage reads in parallel) then opportunistically
	// check for newer packs over the network. Both are best-effort: a
	// failure here just leaves the bundled English-source packs in place.
	useEffect(() => {
		void hydrateCachedPacks(["en", "pl", "de", "es"]).then(() => syncRemotePacks());
	}, []);

	// Opt-in statistics follow the saved choice. Wait for it to load: the default "off" would
	// delete an error saved by the last launch. Screens are counted after the switch is applied.
	useEffect(() => {
		if (hydrated) void setAnalyticsEnabled(analyticsOn);
	}, [hydrated, analyticsOn]);
	useEffect(() => {
		if (hydrated && analyticsOn) track(`screen:${screen}`);
	}, [hydrated, analyticsOn, screen]);

	// Keep the daily streak nudge in sync with state. Each new catch, each
	// persona switch, and each language flip cancels any prior 18:00
	// notification and — if the user has a live streak with no catch
	// today — re-schedules a fresh one in the active persona's voice.
	useEffect(() => {
		void syncStreakNudge({ catchLog, persona, lang: language });
	}, [catchLog, persona, language]);

	return (
		<SafeAreaProvider>
			<View style={styles.shell}>
				<View style={styles.root}>
					<StatusBar style="dark" />
					<Router />
					<Toast />
				</View>
			</View>
		</SafeAreaProvider>
	);
}

const styles = StyleSheet.create({
	shell: {
		flex: 1,
		backgroundColor: PB.cream2,
		alignItems: "center",
	},
	root: {
		flex: 1,
		width: "100%",
		maxWidth: 520,
		backgroundColor: PB.cream,
	},
});
