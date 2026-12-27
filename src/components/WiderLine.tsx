import { StyleSheet, Text, View } from "react-native";
import { Sticker } from "@/components/Sticker";
import names from "@/data/groupNames.json";
import { useT } from "@/i18n/helpers";
import type { WiderAnswer } from "@/lib/widerAnswer";
import { useAppStore } from "@/store/useAppStore";
import { PB } from "@/tokens/pb";

const NAMES: Record<string, (typeof names)[keyof typeof names]> = names;

/**
 * What a scan knows when it isn't sure of the species: "Probably a ground beetle", with the latin
 * family below. Genera have no everyday names, so a genus goes by its family's.
 */
export function WiderLine({ wider }: { wider: WiderAnswer | undefined }) {
	const t = useT();
	const language = useAppStore((s) => s.language);
	if (!wider) return null;
	// An older or newer pack than this app can have a family without a name here: then the order's will do.
	const name = ((wider.level !== "order" && NAMES[wider.family]) || NAMES[wider.order])?.[language];
	if (!name) return null;
	const latin = [t(`wider.${wider.level}`, { latin: wider.latin })];
	if (wider.level === "genus") latin.push(t("wider.family", { latin: wider.family }));
	return (
		<Sticker bg={PB.paper} rotate={-0.5} style={styles.card}>
			<View accessible>
				<Text style={styles.name}>{t("wider.probably", { name })}</Text>
				<Text style={styles.latin}>{latin.join(" · ")}</Text>
			</View>
		</Sticker>
	);
}

const styles = StyleSheet.create({
	card: { marginTop: 14, paddingVertical: 12, paddingHorizontal: 14 },
	name: { fontSize: 20, lineHeight: 25, fontWeight: "800", color: PB.ink },
	latin: { marginTop: 3, fontSize: 13, lineHeight: 18, fontStyle: "italic", color: PB.ink, opacity: 0.75 },
});
