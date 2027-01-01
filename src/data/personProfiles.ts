import { PB } from "@/tokens/pb";

/** Translation-key suffixes: `person.why.{key}` (why someone is suggested) in the i18n packs. */
export type FriendWhyKey = "sharedBugs" | "brooklyn" | "viaMothwhisperer";

export const friendWhyKey = (k: FriendWhyKey): string => `person.why.${k}`;

/** Invented players: dev demos only (`EXPO_PUBLIC_DEMO_PEERS=1`). */
const DEMO_PEERS = process.env.EXPO_PUBLIC_DEMO_PEERS === "1";

export type FriendsRow = {
	name: string;
	emoji: string;
	color: string;
	country: string;
	xp: number;
	rank: number;
	delta: string | null;
	lastBug: string;
	when: string;
	catchEmoji: string;
	rel: "following" | "follower" | "suggested";
	/** Translation key suffix for the "why suggested" line, under `person.why.*`. */
	whyKey?: FriendWhyKey;
};

const DEMO_FRIENDS: FriendsRow[] = [
	{
		name: "mothwhisperer",
		emoji: "🌙",
		color: PB.purple,
		country: "JP",
		xp: 48230,
		rank: 1,
		delta: "+0",
		lastBug: "atla",
		when: "2 hr",
		catchEmoji: "🦋",
		rel: "following",
	},
	{
		name: "bug_dad_42",
		emoji: "🪲",
		color: PB.green,
		country: "DE",
		xp: 41117,
		rank: 2,
		delta: "-1",
		lastBug: "rhin",
		when: "5 hr",
		catchEmoji: "🪲",
		rel: "follower",
	},
	{
		name: "antqueen",
		emoji: "🐜",
		color: PB.red,
		country: "BR",
		xp: 38950,
		rank: 3,
		delta: "+1",
		lastBug: "cica",
		when: "1 d",
		catchEmoji: "🐜",
		rel: "following",
	},
	{
		name: "chitin_chris",
		emoji: "🥚",
		color: PB.yellow,
		country: "US",
		xp: 31044,
		rank: 4,
		delta: "+0",
		lastBug: "mant",
		when: "3 d",
		catchEmoji: "🦗",
		rel: "following",
	},
	{
		name: "wingedfren",
		emoji: "🦋",
		color: PB.pink,
		country: "CA",
		xp: 27800,
		rank: 5,
		delta: "+2",
		lastBug: "mona",
		when: "18 m",
		catchEmoji: "🪰",
		rel: "following",
	},
	{
		name: "larva_loyd",
		emoji: "🐛",
		color: PB.orange,
		country: "UK",
		xp: 21330,
		rank: 7,
		delta: "-1",
		lastBug: "lady",
		when: "4 hr",
		catchEmoji: "🐞",
		rel: "following",
	},
	{
		name: "molt_master",
		emoji: "🦂",
		color: PB.blue,
		country: "AU",
		xp: 19420,
		rank: 8,
		delta: "+3",
		lastBug: "mant",
		when: "6 hr",
		catchEmoji: "🕷",
		rel: "following",
	},
	{
		name: "cricketwitch",
		emoji: "🦗",
		color: PB.green,
		country: "US",
		xp: 18420,
		rank: 11,
		delta: null,
		lastBug: "cica",
		when: "1 hr",
		catchEmoji: "🦗",
		rel: "suggested",
		whyKey: "sharedBugs",
	},
	{
		name: "pillbug_dot",
		emoji: "🥕",
		color: PB.pink,
		country: "NL",
		xp: 14210,
		rank: 18,
		delta: null,
		lastBug: "walk",
		when: "2 hr",
		catchEmoji: "🌿",
		rel: "suggested",
		whyKey: "brooklyn",
	},
	{
		name: "aphid_attic",
		emoji: "🌱",
		color: PB.cream2,
		country: "IE",
		xp: 9120,
		rank: 32,
		delta: null,
		lastBug: "lady",
		when: "2 d",
		catchEmoji: "🐞",
		rel: "suggested",
		whyKey: "viaMothwhisperer",
	},
];

const DEMO_FOLLOWED: string[] = [
	"mothwhisperer",
	"antqueen",
	"chitin_chris",
	"wingedfren",
	"larva_loyd",
	"molt_master",
];

export const FRIENDS: FriendsRow[] = DEMO_PEERS ? DEMO_FRIENDS : [];
export const INITIAL_FOLLOWED: string[] = DEMO_PEERS ? DEMO_FOLLOWED : [];
