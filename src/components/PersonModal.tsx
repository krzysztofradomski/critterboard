import { useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { backend, type FriendNode, type ReportReason } from "@/backend";
import { useToggleFollow } from "@/backend/hooks";
import { Btn } from "@/components/Btn";
import { IconBtn } from "@/components/IconBtn";
import { ModalShell } from "@/components/ModalShell";
import { countryName, useT } from "@/i18n/helpers";
import { levelFromXp } from "@/lib/level";
import { useAppStore } from "@/store/useAppStore";
import { PB } from "@/tokens/pb";

/** What a row of a board or of a friends list knows about a player. */
export type Person = Pick<FriendNode, "userId" | "displayName" | "avatarEmoji" | "country" | "xp" | "rank"> & {
	catches?: number;
	isSelf?: boolean;
};

const REASONS: ReportReason[] = ["name", "cheating", "other"];

export function PersonModal({
	person,
	weekly = false,
	onClose,
	onBlocked,
}: {
	person: Person | null;
	/** The row is from the weekly board: its XP and species are this week's only. */
	weekly?: boolean;
	onClose: () => void;
	/** Load the list again: this player isn't in it any more. */
	onBlocked: () => void;
}) {
	const t = useT();
	const language = useAppStore((s) => s.language);
	const isFollowed = useAppStore((s) => !!person && s.followed.has(person.userId));
	const unfollowUser = useAppStore((s) => s.unfollowUser);
	const showToast = useAppStore((s) => s.showToast);
	const toggleFollow = useToggleFollow();
	const [reporting, setReporting] = useState(false);
	const [busy, setBusy] = useState(false);
	const userId = person?.userId;
	// biome-ignore lint/correctness/useExhaustiveDependencies: another player's card starts afresh.
	useEffect(() => setReporting(false), [userId]);
	if (!person) return null;

	const name = person.displayName;
	/** Tell the server; the toast is behind this dialog, so it closes either way. */
	const send = async (call: Promise<void>, done: () => void) => {
		setBusy(true);
		try {
			await call;
			done();
		} catch {
			showToast({ text: t("person.failed"), icon: "📡" });
		}
		setBusy(false);
		onClose();
	};
	const report = (reason: ReportReason) =>
		send(backend.report(person.userId, reason), () => showToast({ text: t("person.reported"), icon: "📮" }));
	const block = () =>
		Alert.alert(t("person.blockTitle", { name }), t("person.blockBody"), [
			{ text: t("common.cancel"), style: "cancel" },
			{
				text: t("person.block"),
				style: "destructive",
				onPress: () =>
					void send(backend.block(person.userId), () => {
						unfollowUser(person.userId);
						onBlocked();
						showToast({ text: t("person.blocked", { name }), icon: "🚫" });
					}),
			},
		]);

	const about = [
		person.country && person.country !== "private" ? countryName(language, person.country) : null,
		weekly ? null : t("person.level", { level: levelFromXp(person.xp).level }),
	].filter(Boolean);
	const stats = [
		{ label: t(weekly ? "person.stat.xpWeek" : "person.stat.xp"), value: person.xp, color: PB.orange },
		{ label: t(weekly ? "person.stat.speciesWeek" : "person.stat.species"), value: person.catches, color: PB.green },
	].filter((s) => s.value !== undefined);

	return (
		<ModalShell visible onClose={onClose} paddingTop={56}>
			<View style={styles.header}>
				<View style={styles.headerTop}>
					{person.rank === null ? (
						<View />
					) : (
						<View style={styles.rankPill}>
							<Text style={styles.rankText}>{t("person.rank", { rank: person.rank })}</Text>
						</View>
					)}
					<IconBtn onPress={onClose} size={30} fs={13} bg={PB.cream} accessibilityLabel={t("common.close")}>
						✕
					</IconBtn>
				</View>

				<View style={styles.headerRow}>
					<View style={styles.avatar}>
						<Text style={styles.avatarText}>{person.avatarEmoji ?? "🐛"}</Text>
					</View>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Text numberOfLines={1} style={styles.name}>
							{name}
						</Text>
						<Text style={styles.about}>{about.join(" · ")}</Text>
					</View>
				</View>
			</View>

			<View style={styles.statStrip}>
				{stats.map((s, i) => (
					<View key={s.label} style={[styles.stat, i > 0 && styles.statBorder]}>
						<Text style={[styles.statLabel, { color: s.color }]}>{s.label}</Text>
						<Text style={styles.statValue}>{s.value?.toLocaleString()}</Text>
					</View>
				))}
			</View>

			{!person.isSelf && (
				<View style={styles.actions}>
					<Btn
						full
						bg={isFollowed ? PB.cream : PB.green}
						color={isFollowed ? PB.ink : PB.cream}
						onPress={() => toggleFollow(person.userId)}
					>
						{isFollowed ? t("friends.following") : t("friends.follow")}
					</Btn>
					{reporting ? (
						<>
							<Text style={styles.why}>{t("person.reportWhy")}</Text>
							{REASONS.map((reason) => (
								<Btn key={reason} full size="sm" bg={PB.paper} disabled={busy} onPress={() => void report(reason)}>
									{t(`person.reason.${reason}`)}
								</Btn>
							))}
						</>
					) : (
						<View style={{ flexDirection: "row", gap: 8 }}>
							<Btn size="sm" bg={PB.cream} style={{ flex: 1 }} onPress={() => setReporting(true)}>
								{t("person.report")}
							</Btn>
							<Btn size="sm" bg={PB.cream} style={{ flex: 1 }} disabled={busy} onPress={block}>
								{t("person.block")}
							</Btn>
						</View>
					)}
				</View>
			)}
		</ModalShell>
	);
}

const styles = StyleSheet.create({
	header: {
		paddingVertical: 14,
		paddingHorizontal: 14,
		backgroundColor: PB.cream2,
		borderBottomColor: PB.ink,
		borderBottomWidth: 2.5,
	},
	headerTop: { flexDirection: "row", justifyContent: "space-between" },
	rankPill: {
		paddingVertical: 3,
		paddingHorizontal: 9,
		backgroundColor: PB.cream,
		borderColor: PB.ink,
		borderWidth: 2,
		borderRadius: 99,
	},
	rankText: { fontSize: 10, fontWeight: "800", color: PB.ink, letterSpacing: 0.5 },
	headerRow: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 14 },
	avatar: {
		width: 68,
		height: 68,
		borderRadius: 20,
		borderColor: PB.ink,
		borderWidth: 2.5,
		backgroundColor: PB.cream,
		alignItems: "center",
		justifyContent: "center",
		shadowColor: PB.ink,
		shadowOpacity: 1,
		shadowRadius: 0,
		shadowOffset: { width: 3, height: 3 },
	},
	avatarText: { fontSize: 36 },
	name: { fontSize: 22, fontWeight: "800", color: PB.ink, lineHeight: 26 },
	about: { fontSize: 12, color: PB.ink, opacity: 0.75, marginTop: 4, fontWeight: "700" },
	statStrip: { flexDirection: "row" },
	stat: { flex: 1, paddingVertical: 12, paddingHorizontal: 6, alignItems: "center" },
	statBorder: { borderLeftColor: PB.ink, borderLeftWidth: 1.5 },
	statLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 0.5, textAlign: "center" },
	statValue: { fontSize: 18, fontWeight: "800", color: PB.ink, marginTop: 2 },
	actions: { padding: 14, gap: 10, borderTopColor: PB.ink, borderTopWidth: 2.5 },
	why: { fontSize: 13, fontWeight: "800", color: PB.ink },
});
