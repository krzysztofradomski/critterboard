import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Btn } from "@/components/Btn";
import { Sticker } from "@/components/Sticker";
import { useT } from "@/i18n/helpers";
import { useAppStore } from "@/store/useAppStore";
import { PB } from "@/tokens/pb";

/** Shown instead of the app when the saved state can't be read: try again, or start over. */
export function LoadFailed() {
	const t = useT();
	const startFresh = useAppStore((s) => s.startFresh);
	const showToast = useAppStore((s) => s.showToast);
	const [busy, setBusy] = useState(false);
	const [confirm, setConfirm] = useState(false);

	const retry = async () => {
		setConfirm(false);
		setBusy(true);
		await useAppStore.persist.rehydrate();
		setBusy(false);
	};

	const startOver = async () => {
		if (!confirm) {
			setConfirm(true);
			return;
		}
		setConfirm(false);
		if (!(await startFresh())) showToast({ text: t("loadFailed.startOverFailed"), icon: "⚠️", bg: PB.red });
	};

	return (
		<View style={styles.root}>
			<Sticker bg={PB.paper} style={{ padding: 18, gap: 12 }}>
				<Text style={{ fontSize: 48, textAlign: "center" }}>📦</Text>
				<Text style={styles.title}>{t("loadFailed.title")}</Text>
				<Text style={styles.body}>{t("loadFailed.body")}</Text>
				<Btn full bg={PB.green} color={PB.cream} size="lg" disabled={busy} onPress={() => void retry()}>
					{busy ? t("common.loading") : t("common.retry")}
				</Btn>
				<Btn
					full
					bg={confirm ? PB.red : PB.cream}
					color={confirm ? PB.cream : PB.ink}
					size="sm"
					disabled={busy}
					onPress={() => void startOver()}
				>
					{confirm ? t("loadFailed.startOverConfirm") : t("loadFailed.startOver")}
				</Btn>
			</Sticker>
		</View>
	);
}

const styles = StyleSheet.create({
	root: { ...StyleSheet.absoluteFill, backgroundColor: PB.cream, justifyContent: "center", padding: 18 },
	title: { fontSize: 22, fontWeight: "800", color: PB.ink, textAlign: "center" },
	body: { fontSize: 14, fontWeight: "600", color: PB.ink, lineHeight: 20, textAlign: "center" },
});
