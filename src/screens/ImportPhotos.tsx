import * as FileSystem from "expo-file-system/legacy";
import { useEffect, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Candidate } from "@/ai";
import { scanCrops } from "@/ai/scanCrops";
import { syncCatches } from "@/backend/sync";
import { Btn } from "@/components/Btn";
import { IconBtn } from "@/components/IconBtn";
import { bugName, useT } from "@/i18n/helpers";
import { haptics } from "@/lib/haptics";
import { type ImportRow, importPlan } from "@/lib/importPlan";
import { keepPhoto } from "@/lib/photos";
import { SURE, scanOutcome } from "@/lib/scanOutcome";
import { useScanModel } from "@/lib/useScanModel";
import type { RouteParamMap } from "@/navigation/routes";
import { isOnTop, useAppStore, useCurrentRoute } from "@/store/useAppStore";
import { useNav } from "@/store/useNav";
import { PB } from "@/tokens/pb";

type Row = ImportRow & { uri: string; conf: number };

/**
 * Several photos from the library at once: the model looks at them one by one, the player checks the
 * answers, and all of them go into the Dex with their own day and place.
 */
export function ImportPhotos() {
	const { back } = useNav();
	const t = useT();
	const language = useAppStore((s) => s.language);
	const minConfidence = useAppStore((s) => s.profile.minConfidence);
	const dex = useAppStore((s) => s.dex);
	const catchLog = useAppStore((s) => s.catchLog);
	const route = useCurrentRoute();
	// Oldest first, so the first catch of a species is the earliest photo of it.
	const [photos] = useState(() =>
		[...((route.params as Partial<RouteParamMap["importPhotos"]>)?.photos ?? [])].sort(
			(a, b) => (a.taken.at ?? Infinity) - (b.taken.at ?? Infinity),
		),
	);
	const { isReady, error, classify } = useScanModel();
	const [rows, setRows] = useState<Row[]>([]);
	const [adding, setAdding] = useState(false);
	const added = useRef<Promise<void>>(Promise.resolve());

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the model becomes ready; the player's threshold can't change on this screen.
	useEffect(() => {
		if (!isReady) return;
		let stopped = false;
		setRows([]); // a pack update loads the model again: start over with the new one
		void (async () => {
			for (const { uri, taken } of photos) {
				let scores: Candidate[] = [];
				try {
					const crops = await scanCrops(uri);
					try {
						scores = await classify(crops, { topK: Number.POSITIVE_INFINITY, at: taken.place });
					} finally {
						crops.release();
					}
				} catch {
					// Unreadable: a photo without a bug.
				}
				if (stopped) return;
				const { name } = scanOutcome(scores, minConfidence, { photoUri: uri });
				const top = name === "nomatch" ? undefined : scores[0];
				const conf = Math.round((top?.confidence ?? 0) * 100);
				setRows((done) => [...done, { uri, taken, bugId: top?.bugId ?? null, conf, ticked: name === "result" }]);
			}
		})();
		return () => {
			stopped = true;
		};
	}, [isReady]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: only a model that fails to load sends the player back, to Scan, which says what to do.
	useEffect(() => {
		if (error && isOnTop(route)) back();
	}, [error]);

	// The picker made a copy of every photo; the ones that were added have been copied again by then.
	useEffect(
		() => () => {
			void added.current.then(() => {
				const used = new Set(useAppStore.getState().catchLog.map((c) => c.photoUri));
				for (const { uri } of photos) {
					if (used.has(uri) || !uri.startsWith(FileSystem.cacheDirectory ?? "-")) continue;
					void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
				}
			});
		},
		[photos],
	);

	const plan = importPlan(rows, dex, catchLog);
	const chosen = rows.filter((row, i) => row.ticked && (plan[i] === "new" || plan[i] === "again"));
	const scanning = rows.length < photos.length;
	const date = new Intl.DateTimeFormat(language, { dateStyle: "medium" });

	const add = async () => {
		const store = useAppStore.getState();
		const species = plan.filter((p, i) => p === "new" && rows[i]?.ticked).length;
		const at = Date.now();
		for (const [i, { uri, bugId, taken }] of chosen.entries()) {
			if (bugId)
				store.catchBug(bugId, { at: at + i, photoUri: await keepPhoto(uri), takenAt: taken.at, ...taken.place });
		}
		haptics.success();
		store.showToast({ text: t("importPhotos.added", { n: chosen.length, new: species }), icon: "📔", bg: PB.green });
		void syncCatches(); // does nothing with Network off
		if (isOnTop(route)) store.go("dex");
	};

	return (
		<View style={styles.root}>
			<View style={styles.head}>
				<IconBtn onPress={back} accessibilityLabel={t("common.back")}>
					←
				</IconBtn>
				<Text style={styles.title}>{t("importPhotos.title")}</Text>
				<View style={{ width: 38 }} />
			</View>
			<ScrollView contentContainerStyle={styles.list}>
				<Text style={styles.note}>{t("importPhotos.note", { sure: SURE.species * 100 })}</Text>
				{rows.map((row, i) => {
					const status = plan[i];
					const can = status === "new" || status === "again";
					const ticked = can && row.ticked;
					return (
						<Pressable
							key={row.uri}
							accessibilityRole="checkbox"
							accessibilityState={{ checked: ticked, disabled: !can }}
							disabled={!can || adding}
							onPress={() => {
								haptics.select();
								setRows((all) => all.map((r) => (r === row ? { ...r, ticked: !r.ticked } : r)));
							}}
							style={[styles.row, { opacity: can ? 1 : 0.6 }]}
						>
							<Image source={{ uri: row.uri }} style={styles.photo} resizeMode="cover" />
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text numberOfLines={1} style={styles.name}>
									{row.bugId ? bugName(language, row.bugId) : t("importPhotos.none")}
								</Text>
								<Text style={styles.sub}>
									{[row.bugId && `${row.conf}%`, row.taken.at !== null && date.format(row.taken.at)]
										.filter(Boolean)
										.join(" · ")}
								</Text>
								{status ? <Text style={styles.status}>{t(`importPhotos.${status}`)}</Text> : null}
							</View>
							{can ? <Text style={styles.box}>{ticked ? "☑" : "☐"}</Text> : null}
						</Pressable>
					);
				})}
				{scanning ? (
					<Text style={styles.progress} accessibilityLiveRegion="polite">
						{t("importPhotos.progress", { n: rows.length + 1, total: photos.length })}
					</Text>
				) : null}
			</ScrollView>
			<View style={styles.foot}>
				<Btn
					full
					size="lg"
					bg={PB.ink}
					color={PB.yellow}
					disabled={scanning || adding || chosen.length === 0}
					onPress={() => {
						setAdding(true);
						added.current = add();
					}}
				>
					{t("importPhotos.add", { n: chosen.length })}
				</Btn>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	root: { ...StyleSheet.absoluteFill, backgroundColor: PB.yellow, paddingTop: 50, paddingBottom: 24 },
	head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
	title: { fontSize: 16, fontWeight: "800", color: PB.ink },
	list: { padding: 14, gap: 10 },
	note: { fontSize: 13, color: PB.ink },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: 12,
		padding: 8,
		backgroundColor: PB.cream,
		borderColor: PB.ink,
		borderWidth: 2.5,
		borderRadius: 14,
	},
	photo: { width: 64, height: 64, borderRadius: 10, backgroundColor: PB.cream2 },
	name: { fontSize: 15, fontWeight: "800", color: PB.ink },
	sub: { marginTop: 2, fontSize: 12, color: PB.ink, opacity: 0.7 },
	status: { marginTop: 2, fontSize: 12, fontWeight: "700", color: PB.ink },
	box: { fontSize: 24, color: PB.ink, paddingHorizontal: 6 },
	progress: { paddingVertical: 12, textAlign: "center", fontSize: 14, fontWeight: "700", color: PB.ink },
	foot: { paddingHorizontal: 14, paddingTop: 8 },
});
