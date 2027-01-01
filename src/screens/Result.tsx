import { shareAsync } from "expo-sharing";
import React from "react";
import { Alert, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { chatOffered } from "@/ai/appleChat";
import { useNearbySightings, useTrainingMarks } from "@/backend/hooks";
import { Btn } from "@/components/Btn";
import { BugIcon } from "@/components/BugIcon";
import { CatchPhoto } from "@/components/CatchPhoto";
import { IconBtn } from "@/components/IconBtn";
import { ImageSearchCard } from "@/components/ImageSearchCard";
import { NameItSheet } from "@/components/NameItSheet";
import { PhotoLightbox } from "@/components/PhotoLightbox";
import { ShareTick, useCanShareTraining } from "@/components/ShareTick";
import {
	Section,
	SpeciesAbout,
	SpeciesBadges,
	SpeciesLifeCycle,
	SpeciesSeason,
	SpeciesSize,
} from "@/components/SpeciesSections";
import { Sticker } from "@/components/Sticker";
import { BUGS, findBug } from "@/data/bugs";
import { factTiles, orderKey } from "@/data/speciesFacts";
import { useBugName, useT } from "@/i18n/helpers";
import { haptics } from "@/lib/haptics";
import { prepareSearchPhoto } from "@/lib/prepareSearchPhoto";
import { type ResultAction, resultAction } from "@/lib/resultAction";
import { isRepeat, latestPhotoFor, seenAt, seenOnDay } from "@/lib/streak";
import { useAddCatch } from "@/lib/useAddCatch";
import { useChatAvailability } from "@/lib/useChatAvailability";
import type { RouteParamMap } from "@/navigation/routes";
import { usePersona } from "@/personas/hooks";
import { useAppStore, useCurrentRoute } from "@/store/useAppStore";
import { useNav } from "@/store/useNav";
import { PB, RARITY_COLOR, UNDERLINE } from "@/tokens/pb";

/** How many of the later sightings are listed. */
const LATEST = 5;

const BUTTON: Record<ResultAction, string> = {
	add: "result.addToDex",
	again: "result.again",
	share: "result.share",
	hunt: "home.hunt",
};

export function Result() {
	const { go, back } = useNav();
	const persona = useAppStore((s) => s.persona);
	const showToast = useAppStore((s) => s.showToast);
	const removeFromDex = useAppStore((s) => s.removeFromDex);
	const dex = useAppStore((s) => s.dex);
	const minConfidence = useAppStore((s) => s.profile.minConfidence);
	const route = useCurrentRoute();
	const params = route.params as Partial<RouteParamMap["result"]> | undefined;
	const id = params?.id ?? "mona";
	const photoUri = params?.photoUri ?? null;
	const bug = findBug(id) ?? BUGS[0];
	const t = useT();
	const localizedName = useBugName(bug?.id ?? "lady");
	const catchLog = useAppStore((s) => s.catchLog);
	const nearby = useNearbySightings().filter((x) => x.bugId === id).length;
	const [lightboxOpen, setLightboxOpen] = React.useState(false);
	// The persona's line stays; asking it more only where chat can run (Apple Intelligence).
	const canChat = chatOffered(useChatAvailability());
	const trainingMarkFor = useTrainingMarks();
	const [nameItOpen, setNameItOpen] = React.useState(false);
	const [shareTraining, setShareTraining] = React.useState(true);
	const canShare = useCanShareTraining();
	const addCatch = useAddCatch();
	const [added, setAdded] = React.useState<ResultAction | null>(null);
	const P = usePersona(persona);
	const language = useAppStore((s) => s.language);
	if (!bug) return null;

	const alreadyCaught = dex.has(bug.id);
	// Only a fresh scan carries a model confidence; opening a bug from the Dex has none.
	const conf = params?.conf;
	const unsure = conf !== undefined && !params?.sure;
	const tiles = factTiles(bug, language, t);
	const order = orderKey(bug);
	// The first catch, then the latest sightings since: each with its date and, when known, its place.
	const mine = alreadyCaught ? catchLog.filter((e) => e.id === bug.id) : [];
	const myCatch = mine[0];
	const sightings = [...mine.slice(0, 1), ...mine.slice(1).slice(-LATEST).reverse()];
	const repeat = isRepeat(bug.id, dex, catchLog);
	const namedOnly = alreadyCaught && !repeat && conf === undefined;
	// Only on a Dex entry: a fresh scan's photo isn't the one that was shared.
	const trainingMark = alreadyCaught && conf === undefined ? trainingMarkFor(bug.id) : null;
	// The day this scan is a sighting of; a library photo without a date may have been added before.
	const seen = params?.taken ? params.taken.at : Date.now();
	const newDay = seen !== null && !seenOnDay(mine, bug.id, seen);
	// Just added: the button stays as it was until the Dex opens, so a second tap can't hit "Share".
	const action = added ?? resultAction({ inDex: alreadyCaught, repeat, fresh: conf !== undefined, newDay });
	const adds = action === "add" || action === "again";
	const shownPhoto = photoUri ?? (alreadyCaught ? (latestPhotoFor(catchLog, bug.id) ?? null) : null);

	const share = async () => {
		const message = t("result.shareText", { name: localizedName, latin: bug.latin, emoji: bug.emoji });
		// A copy without the photo's metadata, which can say where it was taken; no photo if that fails.
		const copy = shownPhoto ? await prepareSearchPhoto(shownPhoto, false).catch(() => null) : null;
		const url = copy?.uri;
		// iOS shares the photo with the text. Android's Share takes only text and expo-sharing only a file: the photo wins.
		const shared =
			url && Platform.OS === "android"
				? shareAsync(url, { mimeType: "image/jpeg", dialogTitle: message })
				: Share.share(url ? { message, url } : { message });
		await shared.catch(() => undefined);
	};

	const snarkLine = bug.rarity === "legendary" ? P.lines.legendary(localizedName) : P.lines.common(localizedName);

	const bg = bug.rarity === "legendary" ? PB.purple : bug.rarity === "epic" ? PB.pink : PB.orange;

	const onAdd = () => {
		// Defence in depth: the scanner already filters these out.
		if (conf !== undefined && conf < minConfidence) {
			haptics.warning();
			showToast({ text: t("result.tooUnsure", { min: minConfidence }), icon: "🤔", bg: PB.yellow });
			return;
		}
		setAdded(action);
		addCatch(bug, photoUri, {
			name: localizedName,
			taken: params?.taken,
			...(canShare && shareTraining && photoUri
				? { share: { kind: "confirmed" as const, top3: params?.top3, top3p: params?.top3p, aim: params?.aim } }
				: {}),
		});
	};

	const titleColor = bug.rarity === "legendary" ? PB.cream : PB.ink;
	const personaShort = P.name.split(" ").pop()?.toUpperCase() ?? "";

	return (
		<View style={[styles.root, { backgroundColor: bg }]}>
			<View style={styles.head}>
				<IconBtn onPress={back} accessibilityLabel={t("common.back")}>
					←
				</IconBtn>
				<Text style={[styles.headTitle, { color: titleColor }]}>
					{t(unsure ? "disambiguate.headTitle" : "result.headTitle")}
				</Text>
				<View style={{ width: 38 }} />
			</View>

			<PhotoLightbox uri={shownPhoto} visible={lightboxOpen} onClose={() => setLightboxOpen(false)} />
			{photoUri && (
				<NameItSheet
					visible={nameItOpen}
					photoUri={photoUri}
					top3={params?.top3}
					top3p={params?.top3p}
					aim={params?.aim}
					taken={params?.taken}
					onClose={() => setNameItOpen(false)}
				/>
			)}

			<ScrollView contentContainerStyle={styles.scroll}>
				{/* Tapping anywhere on the card opens the photo full screen. */}
				<Pressable
					disabled={!shownPhoto}
					onPress={() => setLightboxOpen(true)}
					accessibilityRole={shownPhoto ? "imagebutton" : undefined}
					accessibilityLabel={shownPhoto ? t("result.openPhoto") : undefined}
				>
					<Sticker bg={PB.cream} rotate={-1} style={styles.heroSticker}>
						<View style={styles.heroImage}>
							{/* The photo, else the species' sticker icon (or its emoji when there is no icon). */}
							<CatchPhoto
								uri={shownPhoto}
								fallback={
									<View style={styles.heroIcon}>
										<BugIcon bug={bug} size={168} />
									</View>
								}
							/>
							<View style={[styles.tierBadge, { backgroundColor: RARITY_COLOR[bug.rarity] }]}>
								<Text style={styles.tierText}>
									{bug.tier} {t(`dex.filter.${bug.rarity}`).toUpperCase()}
								</Text>
							</View>
							{/* A species only ever named by the player earns no XP (scoredSpecies). */}
							{namedOnly ? null : (
								<View style={styles.xpBadge}>
									<Text style={styles.xpText}>+{bug.xp} XP</Text>
								</View>
							)}
							{trainingMark ? (
								<View
									style={[styles.trainBand, { backgroundColor: trainingMark === "shared" ? PB.green : PB.yellow }]}
									accessibilityLabel={t(`training.mark.${trainingMark}A11y`)}
								>
									<Text style={[styles.trainText, { color: trainingMark === "shared" ? PB.cream : PB.ink }]}>
										{trainingMark === "shared" ? "🎓" : "⏳"} {t(`training.mark.${trainingMark}`)}
									</Text>
								</View>
							) : null}
						</View>
						<View style={{ padding: 14 }}>
							<Text style={styles.bugName}>{localizedName}</Text>
							<Text style={styles.bugLatin}>{bug.latin}</Text>
							{myCatch?.source === "manual" && conf === undefined ? (
								<Text style={styles.namedTag}>✍️ {t("nameIt.tag")}</Text>
							) : null}
							{order && (
								<Text style={styles.taxon}>
									{t(order)}
									{bug.facts?.fa ? ` · ${bug.facts.fa}` : ""}
								</Text>
							)}
							{conf !== undefined && (
								<>
									<View style={styles.confRow}>
										<Text style={styles.confLabel}>{t("result.confidence")}</Text>
										<Text style={[styles.confValue, { color: PB.green }]}>{conf}%</Text>
									</View>
									<View style={styles.confBar}>
										<View style={[styles.confFill, { width: `${conf}%` }]} />
									</View>
								</>
							)}
						</View>
					</Sticker>
				</Pressable>

				<SpeciesBadges bug={bug} />

				<Sticker
					bg={P.cardBg}
					rotate={1.5}
					style={{ marginTop: 14, paddingVertical: 10, paddingHorizontal: 12 }}
					onPress={canChat ? () => go("chat", { topic: localizedName }) : undefined}
				>
					<View style={styles.snarkRow}>
						<View style={[styles.snarkAvatar, { backgroundColor: PB.cream }]}>
							<Text style={{ fontSize: 16 }}>{P.emoji}</Text>
						</View>
						<View style={{ flex: 1 }}>
							<Text style={styles.snarkLine}>{snarkLine}</Text>
							{canChat ? <Text style={styles.snarkCta}>{t("result.askCta", { name: personaShort })}</Text> : null}
						</View>
					</View>
				</Sticker>

				<SpeciesAbout bug={bug} lang={language} />

				{tiles && (
					<>
						<View style={styles.factGrid}>
							{tiles.map((tile) => (
								<View key={tile.label} style={styles.factTile}>
									<Text style={[styles.factLabel, { color: tile.color }]}>{tile.label.toUpperCase()}</Text>
									<Text style={styles.factValue}>{tile.value}</Text>
								</View>
							))}
						</View>
						<Text style={styles.familyNote}>{t("facts.familyNote")}</Text>
					</>
				)}

				{myCatch && (
					<Section title={t("result.yourCatch")} color={PB.red}>
						{sightings.map((e, i) => {
							const { lat, lng } = e;
							const date = new Intl.DateTimeFormat(language, { dateStyle: "long" }).format(seenAt(e) ?? e.at);
							return (
								<View key={`${e.at}`} style={{ marginBottom: 6 }}>
									{i === 1 ? <Text style={styles.seenTimes}>{t("result.seenTimes", { n: mine.length })}</Text> : null}
									<Text style={styles.catchDate}>
										{i > 0 ? date : t(seenAt(e) === null ? "result.addedOn" : "result.caughtOn", { date })}
									</Text>
									{lat !== undefined && lng !== undefined && (
										<Pressable
											accessibilityRole="button"
											accessibilityLabel={`${t("result.showOnMap")}, ${date}`}
											onPress={() => go("map", { focus: { lat, lng } })}
											style={{ marginTop: 6, alignSelf: "flex-start" }}
										>
											<Text style={styles.linkText}>{t("result.showOnMap")}</Text>
										</Pressable>
									)}
								</View>
							);
						})}
					</Section>
				)}

				<SpeciesSize bug={bug} lang={language} name={localizedName} />
				<SpeciesSeason bug={bug} lang={language} nearby={nearby} />
				<SpeciesLifeCycle bug={bug} />

				{alreadyCaught && conf === undefined && shownPhoto ? <ImageSearchCard photoUri={shownPhoto} /> : null}

				<View style={{ marginTop: 14 }}>
					{adds && photoUri ? <ShareTick value={shareTraining} onChange={setShareTraining} /> : null}
					{/* Only a scan (which always has a confidence) can add a species. Opened from a
              sighting, a region sample or the like, an uncaught species is something to hunt. */}
					<Btn
						full
						bg={PB.ink}
						color={PB.yellow}
						size="lg"
						onPress={adds ? onAdd : action === "share" ? () => void share() : () => go("scan", { hint: bug.id })}
					>
						{t(BUTTON[action])}
					</Btn>
					{action === "again" ? (
						<Pressable accessibilityRole="button" style={styles.removeLink} onPress={() => void share()}>
							<Text style={styles.nameItText}>{t("result.share")}</Text>
						</Pressable>
					) : null}
					{/* A fresh scan with a photo: the model may be wrong, so the player can name it. */}
					{conf !== undefined && photoUri ? (
						<Pressable accessibilityRole="button" style={styles.removeLink} onPress={() => setNameItOpen(true)}>
							<Text style={styles.nameItText}>{t("nameIt.link")}</Text>
						</Pressable>
					) : null}
					{alreadyCaught && conf === undefined ? (
						<Pressable
							accessibilityRole="button"
							style={styles.removeLink}
							onPress={() =>
								Alert.alert(t("result.removeTitle"), t("result.removeBody", { name: localizedName }), [
									{ text: t("common.cancel"), style: "cancel" },
									{
										text: t("result.removeCta"),
										style: "destructive",
										onPress: () => {
											void removeFromDex(bug.id);
											go("dex");
										},
									},
								])
							}
						>
							<Text style={styles.removeText}>{t("result.removeFromDex")}</Text>
						</Pressable>
					) : null}
				</View>
			</ScrollView>
		</View>
	);
}

const styles = StyleSheet.create({
	root: { ...StyleSheet.absoluteFill, paddingTop: 50, paddingBottom: 16 },
	head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
	headTitle: { fontSize: 16, fontWeight: "800" },
	scroll: { paddingVertical: 12, paddingHorizontal: 14 },
	heroSticker: { padding: 0, overflow: "hidden" },
	heroIcon: {
		position: "absolute",
		top: 0,
		right: 0,
		bottom: 0,
		left: 0,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: PB.cream2,
	},
	heroImage: { height: 200, position: "relative", backgroundColor: "#fff", overflow: "hidden" },
	tierBadge: {
		position: "absolute",
		top: 10,
		left: 10,
		paddingVertical: 4,
		paddingHorizontal: 10,
		borderColor: PB.ink,
		borderWidth: 2,
		borderRadius: 99,
	},
	tierText: { fontSize: 11, fontWeight: "800", color: PB.ink },
	xpBadge: {
		position: "absolute",
		top: 10,
		right: 10,
		paddingVertical: 4,
		paddingHorizontal: 10,
		backgroundColor: PB.green,
		borderColor: PB.ink,
		borderWidth: 2,
		borderRadius: 99,
	},
	xpText: { fontSize: 11, fontWeight: "800", color: PB.cream },
	bugName: { fontSize: 28, fontWeight: "800", color: PB.ink, lineHeight: 28 },
	bugLatin: { fontSize: 13, color: PB.ink, opacity: 0.6, marginTop: 4, fontStyle: "italic" },
	confRow: { marginTop: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
	confLabel: { fontSize: 11, fontWeight: "800", color: PB.ink, letterSpacing: 0.5 },
	confValue: { fontSize: 18, fontWeight: "800" },
	confBar: {
		marginTop: 6,
		height: 14,
		backgroundColor: PB.cream2,
		borderColor: PB.ink,
		borderWidth: 2,
		borderRadius: 99,
		overflow: "hidden",
	},
	confFill: { height: "100%", backgroundColor: PB.green, borderRightColor: PB.ink, borderRightWidth: 2 },
	snarkRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
	snarkAvatar: {
		width: 32,
		height: 32,
		borderRadius: 99,
		borderColor: PB.ink,
		borderWidth: 2,
		alignItems: "center",
		justifyContent: "center",
	},
	snarkLine: { fontSize: 14, color: PB.ink, fontWeight: "600", lineHeight: 18 },
	snarkCta: { marginTop: 4, fontSize: 10, fontWeight: "800", color: PB.ink, opacity: 0.7 },
	factGrid: { marginTop: 14, flexDirection: "row", flexWrap: "wrap", gap: 10 },
	factTile: {
		width: "47%",
		backgroundColor: PB.cream,
		borderColor: PB.ink,
		borderWidth: 2.5,
		borderRadius: 12,
		shadowColor: PB.ink,
		shadowOpacity: 1,
		shadowRadius: 0,
		shadowOffset: { width: 3, height: 3 },
		padding: 10,
	},
	factLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
	factValue: { fontSize: 13, fontWeight: "800", color: PB.ink, marginTop: 3, lineHeight: 16 },
	familyNote: { marginTop: 8, fontSize: 11, color: PB.ink, opacity: 0.7, textAlign: "center" },
	taxon: { fontSize: 12, fontWeight: "800", color: PB.ink, marginTop: 6 },
	catchDate: { fontSize: 15, fontWeight: "800", color: PB.ink },
	seenTimes: { fontSize: 12, fontWeight: "800", color: PB.ink, opacity: 0.7, marginTop: 4, marginBottom: 4 },
	linkText: { fontSize: 13, fontWeight: "800", color: PB.ink, ...UNDERLINE },
	removeLink: { marginTop: 14, alignSelf: "center", paddingVertical: 8, paddingHorizontal: 16 },
	nameItText: { fontSize: 14, fontWeight: "700", color: PB.ink, ...UNDERLINE },
	trainBand: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
		paddingVertical: 6,
		borderTopWidth: 2,
		borderColor: PB.ink,
		alignItems: "center",
	},
	trainText: { fontSize: 12, fontWeight: "800", letterSpacing: 0.3 },
	namedTag: { marginTop: 4, fontSize: 12, fontWeight: "700", color: PB.ink, opacity: 0.75 },
	removeText: { fontSize: 13, fontWeight: "800", color: PB.ink, opacity: 0.7, ...UNDERLINE },
});
