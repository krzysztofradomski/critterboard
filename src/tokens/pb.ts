/**
 * Critterboard design tokens (the "PB" palette in the prototype).
 * Stickered, ink-bordered, deliberately chunky. Every screen layers
 * cream paper over a colored hero band, with 2.5 px ink borders and
 * hard offset shadows.
 */

export const PB = {
	cream: "#fff4dc",
	cream2: "#ffe9b8",
	ink: "#1a1208",
	paper: "#fffaef",
	red: "#ee3d3d",
	orange: "#ff8a3a",
	yellow: "#ffcb24",
	green: "#3ea34d",
	blue: "#2a6df0",
	purple: "#8a4dd4",
	pink: "#ff7eb3",
} as const;

export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

export const RARITY_COLOR: Record<Rarity, string> = {
	common: PB.cream2,
	uncommon: PB.yellow,
	rare: PB.blue,
	epic: PB.purple,
	legendary: PB.pink,
};

/**
 * Underline for a standalone text link, drawn as a border below the text box. iOS puts
 * `textDecorationLine` tight under the baseline and clips it on smaller text boxes.
 * The link's container must hug the text (alignSelf), or the line runs full width.
 */
export const UNDERLINE = { borderBottomWidth: 1.5, borderBottomColor: PB.ink, paddingBottom: 1 } as const;
