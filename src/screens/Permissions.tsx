import { Camera } from "expo-camera";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { useMemo, useState } from "react";
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Btn } from "@/components/Btn";
import { Sticker } from "@/components/Sticker";
import { useT } from "@/i18n/helpers";
import { haptics } from "@/lib/haptics";
import { askPermission } from "@/lib/permission";
import { useAppStore } from "@/store/useAppStore";
import { useNav } from "@/store/useNav";
import { PB } from "@/tokens/pb";

type Choice = "allow" | "skip" | null;

type PermissionItem = {
	id: "camera" | "location" | "notifs";
	emoji: string;
	color: string;
	/** Required status key under `permissions.need.*` */
	needKey: "recommended" | "optional";
};

const IS_WEB = Platform.OS === "web";

/** Nothing here is required, the camera included: scanning a photo from the gallery works without it. */
const ITEMS: PermissionItem[] = [
	{ id: "camera", emoji: "📷", color: PB.green, needKey: "recommended" },
	{ id: "location", emoji: "📍", color: PB.blue, needKey: "recommended" },
	{ id: "notifs", emoji: "🔔", color: PB.orange, needKey: "optional" },
];

/**
 * Detect whether the running browser can actually prompt for camera
 * access. Mobile Safari requires:
 *   - A secure context (HTTPS or localhost). Non-HTTPS pages have
 *     `window.isSecureContext === false` and `navigator.mediaDevices`
 *     undefined, so `getUserMedia` is unreachable.
 *   - The `navigator.mediaDevices.getUserMedia` API.
 *
 * Returns a tagged reason so the UI can give the user a useful hint.
 */
function diagnoseWebCameraAvailability(): "ok" | "insecure" | "unsupported" {
	if (typeof window === "undefined" || typeof navigator === "undefined") return "unsupported";
	if (window.isSecureContext === false) return "insecure";
	if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
		return "unsupported";
	}
	return "ok";
}

export function Permissions() {
	const { go } = useNav();
	const showToast = useAppStore((s) => s.showToast);
	const setOnboarded = useAppStore((s) => s.setOnboarded);
	const t = useT();
	const [camera, setCamera] = useState<Choice>(null);
	const [location, setLocation] = useState<Choice>(null);
	const [notifs, setNotifs] = useState<Choice>(null);

	/** Permissions the system won't prompt for again: only its settings can allow them now. */
	const [blocked, setBlocked] = useState<Partial<Record<PermissionItem["id"], boolean>>>({});

	const values: Record<PermissionItem["id"], Choice> = useMemo(
		() => ({ camera, location, notifs }),
		[camera, location, notifs],
	);

	const setValue = (id: PermissionItem["id"], v: Choice) => {
		if (id === "camera") setCamera(v);
		if (id === "location") setLocation(v);
		if (id === "notifs") setNotifs(v);
	};

	/**
	 * "Allow" doesn't just paint a green pill — it triggers the OS-level
	 * prompt. If the user denies at the OS layer we still mark our UI as
	 * 'skip' so the flow can continue.
	 *
	 * Camera on the web is special: `expo-camera`'s web shim swallows the
	 * underlying `getUserMedia` failure and returns DENIED, leaving the
	 * user stuck with no explanation. So before delegating, we run a
	 * cheap pre-flight on web that distinguishes:
	 *   - HTTP (non-secure context) — common on Expo dev servers
	 *   - Missing `mediaDevices.getUserMedia` API
	 * and surface a toast explaining the gallery-picker fallback.
	 */
	const requestPermission = async (id: PermissionItem["id"]) => {
		haptics.tap();
		if (id === "camera" && IS_WEB) {
			const diag = diagnoseWebCameraAvailability();
			if (diag !== "ok") {
				const key = diag === "insecure" ? "permissions.cameraNeedsHttps" : "permissions.cameraUnavailableWeb";
				showToast({ text: t(key), icon: "📷", bg: PB.cream2 });
				setValue("camera", "skip");
				return;
			}
		}
		const request = {
			camera: () => Camera.requestCameraPermissionsAsync(),
			location: () => Location.requestForegroundPermissionsAsync(),
			notifs: () => Notifications.requestPermissionsAsync(),
		}[id];
		const answer = await askPermission(request, !!blocked[id], () => void Linking.openSettings());
		const { granted } = answer;
		// A browser has no settings page the app could open.
		setBlocked((prev) => ({ ...prev, [id]: answer.blocked && !IS_WEB }));
		if (id === "camera" && IS_WEB && !granted) {
			showToast({ text: t("permissions.cameraUnavailableWeb"), icon: "📷", bg: PB.cream2 });
		}
		setValue(id, granted ? "allow" : "skip");
	};

	// Any decision (allow or skip) will do.
	const ready = !!(camera && location && notifs);

	const finish = () => {
		// Mark onboarding done so the next cold launch lands on home directly.
		// The `onRehydrateStorage` hook on the store reads this flag.
		setOnboarded(true);
		go("home");
		if (camera === "allow") {
			showToast({ text: t("permissions.readyToast"), icon: "🪲", bg: PB.green });
		}
	};

	return (
		<View style={styles.root}>
			<View style={styles.header}>
				<View style={styles.headerRow}>
					<View style={styles.headerIcon}>
						<Text style={{ fontSize: 22 }}>🔐</Text>
					</View>
					<View style={{ flex: 1 }}>
						<Text style={styles.title}>{t("permissions.title")}</Text>
						<Text style={styles.sub}>{t("permissions.sub")}</Text>
					</View>
				</View>
			</View>

			<View style={styles.dots}>
				{ITEMS.map((it) => {
					const v = values[it.id];
					return (
						<View
							key={it.id}
							style={[styles.dot, { backgroundColor: v === "allow" ? PB.green : v === "skip" ? PB.cream2 : PB.paper }]}
						/>
					);
				})}
			</View>

			<ScrollView contentContainerStyle={styles.scroll}>
				{ITEMS.map((it) => {
					const v = values[it.id];
					const allowed = v === "allow";
					const skipped = v === "skip";
					const decided = allowed || skipped;

					return (
						<Sticker key={it.id} bg={PB.paper} style={[styles.card, decided && { opacity: 0.92 }]}>
							<View style={[styles.cardHead, { backgroundColor: it.color }]}>
								<View style={styles.cardHeadIcon}>
									<Text style={{ fontSize: 22 }}>{it.emoji}</Text>
								</View>
								<View style={{ flex: 1, minWidth: 0 }}>
									<Text style={styles.cardTitle}>{t(`permissions.items.${it.id}.title`)}</Text>
									<Text style={styles.cardNeed}>{t(`permissions.need.${it.needKey}`).toUpperCase()}</Text>
								</View>
								{decided ? (
									<View style={[styles.statusPill, { backgroundColor: allowed ? PB.green : PB.cream }]}>
										<Text style={[styles.statusPillText, { color: allowed ? PB.cream : PB.ink }]}>
											{allowed ? t("permissions.allowed") : t("permissions.skipped")}
										</Text>
									</View>
								) : null}
							</View>

							<View style={{ paddingVertical: 12, paddingHorizontal: 14 }}>
								<Text style={styles.desc}>{t(`permissions.items.${it.id}.desc`)}</Text>
								<View style={{ marginTop: 10, gap: 4 }}>
									{(["b1", "b2", "b3"] as const).map((bKey) => (
										<View key={bKey} style={{ flexDirection: "row", gap: 8 }}>
											<Text style={styles.bulletCheck}>✓</Text>
											<Text style={styles.bullet}>{t(`permissions.items.${it.id}.${bKey}`)}</Text>
										</View>
									))}
								</View>
								<View style={styles.choiceRow}>
									<Pressable
										accessibilityRole="button"
										accessibilityState={{ selected: skipped }}
										onPress={() => setValue(it.id, "skip")}
										style={[styles.choiceBtn, { backgroundColor: skipped ? PB.ink : PB.cream }]}
									>
										<Text style={[styles.choiceText, { color: skipped ? PB.cream : PB.ink }]}>
											{t("permissions.notNow")}
										</Text>
									</Pressable>
									<Pressable
										accessibilityRole="button"
										accessibilityState={{ selected: allowed }}
										onPress={() => requestPermission(it.id)}
										style={[styles.choiceBtn, { backgroundColor: allowed ? PB.green : it.color }]}
									>
										<Text style={[styles.choiceText, { color: allowed ? PB.cream : PB.ink }]}>
											{blocked[it.id] ? t("permissions.openSettings") : t("permissions.allow")}
										</Text>
									</Pressable>
								</View>
							</View>
						</Sticker>
					);
				})}
			</ScrollView>

			<View style={styles.footer}>
				<Btn
					full
					bg={ready ? PB.ink : PB.cream}
					color={ready ? PB.yellow : PB.ink}
					size="lg"
					onPress={ready ? finish : undefined}
					disabled={!ready}
				>
					{ready ? t("permissions.continue") : t("permissions.decideRest")}
				</Btn>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	root: { ...StyleSheet.absoluteFill, backgroundColor: PB.cream, paddingTop: 50 },
	header: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 8 },
	headerRow: { flexDirection: "row", gap: 10, alignItems: "center" },
	headerIcon: {
		width: 44,
		height: 44,
		borderRadius: 12,
		borderColor: PB.ink,
		borderWidth: 2.5,
		backgroundColor: PB.red,
		alignItems: "center",
		justifyContent: "center",
		shadowColor: PB.ink,
		shadowOpacity: 1,
		shadowRadius: 0,
		shadowOffset: { width: 2, height: 2 },
	},
	title: { fontSize: 24, fontWeight: "800", color: PB.ink, lineHeight: 24 },
	sub: { fontSize: 12, color: PB.ink, opacity: 0.7, fontWeight: "600", marginTop: 4 },
	dots: { paddingVertical: 6, paddingHorizontal: 18, flexDirection: "row", gap: 6 },
	dot: { flex: 1, height: 6, borderRadius: 99, borderColor: PB.ink, borderWidth: 1.5 },
	scroll: { paddingHorizontal: 14, paddingVertical: 4, paddingBottom: 14, gap: 12 },
	card: { padding: 0, overflow: "hidden" },
	cardHead: {
		paddingVertical: 12,
		paddingHorizontal: 14,
		borderBottomColor: PB.ink,
		borderBottomWidth: 2.5,
		flexDirection: "row",
		alignItems: "center",
		gap: 12,
	},
	cardHeadIcon: {
		width: 42,
		height: 42,
		borderRadius: 12,
		borderColor: PB.ink,
		borderWidth: 2.5,
		backgroundColor: PB.cream,
		alignItems: "center",
		justifyContent: "center",
		shadowColor: PB.ink,
		shadowOpacity: 1,
		shadowRadius: 0,
		shadowOffset: { width: 2, height: 2 },
	},
	cardTitle: { fontSize: 18, fontWeight: "800", color: PB.cream, lineHeight: 18 },
	cardNeed: { fontSize: 11, color: PB.cream, opacity: 0.95, marginTop: 3, fontWeight: "700", letterSpacing: 0.4 },
	statusPill: {
		paddingVertical: 4,
		paddingHorizontal: 10,
		borderColor: PB.ink,
		borderWidth: 2,
		borderRadius: 99,
		shadowColor: PB.ink,
		shadowOpacity: 1,
		shadowRadius: 0,
		shadowOffset: { width: 1.5, height: 1.5 },
	},
	statusPillText: { fontSize: 11, fontWeight: "800" },
	desc: { fontSize: 13, color: PB.ink, fontWeight: "600", lineHeight: 18 },
	bulletCheck: { marginTop: 2, fontSize: 10, fontWeight: "800", color: PB.green },
	bullet: { fontSize: 11, color: PB.ink, opacity: 0.75 },
	choiceRow: { marginTop: 12, flexDirection: "row", gap: 8 },
	choiceBtn: {
		flex: 1,
		paddingVertical: 9,
		alignItems: "center",
		borderColor: PB.ink,
		borderWidth: 2.5,
		borderRadius: 12,
		shadowColor: PB.ink,
		shadowOpacity: 1,
		shadowRadius: 0,
		shadowOffset: { width: 3, height: 3 },
	},
	choiceText: { fontSize: 13, fontWeight: "800" },
	footer: {
		paddingHorizontal: 14,
		paddingBottom: 30,
		paddingTop: 14,
		borderTopColor: PB.ink,
		borderTopWidth: 2.5,
		backgroundColor: PB.cream2,
	},
});
