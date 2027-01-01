import {
	createElement,
	Fragment,
	type FunctionComponent,
	isValidElement,
	type ReactNode,
	useEffect,
	useRef,
} from "react";
import { vi } from "vitest";

import { change } from "./mount";

/**
 * A stand-in for React Native that remembers what is on the screen, so a test can read it and press
 * it: `vi.mock("react-native", async () => (await import("../../screen")).reactNative)`.
 */
type Props = {
	children?: ReactNode;
	accessibilityLabel?: string;
	disabled?: boolean;
	onPress?: () => unknown;
	[prop: string]: unknown;
};
type Part = { type: string; props: Props };

const onScreen = new Set<Part>();

function part(type: string): FunctionComponent<Props> {
	return (props) => {
		const self = useRef<Part>({ type, props }).current;
		self.props = props;
		useEffect(() => {
			onScreen.add(self);
			return () => void onScreen.delete(self);
		}, [self]);
		return type === "Text" ? null : (props.children ?? null);
	};
}

const textIn = (node: ReactNode): string => {
	if (typeof node === "string" || typeof node === "number") return String(node);
	if (Array.isArray(node)) return node.map(textIn).join("");
	return isValidElement<Props>(node) ? textIn(node.props.children) : "";
};

/** Every part of this type on the screen now. */
export const parts = (type: string): Props[] => [...onScreen].filter((p) => p.type === type).map((p) => p.props);

/** Is this text on the screen? */
export const shows = (text: string): boolean => parts("Text").some((p) => textIn(p.children).includes(text));

/** The button with this label (as a screen reader says it) or text. */
export function button(name: string): Props | undefined {
	return parts("Pressable").find((p) => (p.accessibilityLabel ?? textIn(p.children)).includes(name));
}

export async function press(name: string): Promise<void> {
	const target = button(name);
	if (!target?.onPress || target.disabled) throw new Error(`nothing to press called "${name}"`);
	await change(() => target.onPress?.());
}

type Item = { id: string };
type ListProps = {
	data: readonly Item[];
	keyExtractor: (item: Item) => string;
	renderItem: (row: { item: Item }) => ReactNode;
	ListHeaderComponent: ReactNode;
	ListEmptyComponent: ReactNode;
};

class Value {
	interpolate() {
		return this;
	}
}
const animation = () => ({ start: () => undefined, stop: () => undefined });

export const reactNative = {
	Alert: { alert: vi.fn<(title: string, body: string, buttons: { text: string; onPress?: () => void }[]) => void>() },
	Animated: { View: part("View"), Value, loop: animation, sequence: animation, timing: animation },
	AppState: { addEventListener: () => ({ remove: () => undefined }) },
	FlatList: (props: ListProps) => [
		createElement(Fragment, { key: "header" }, props.ListHeaderComponent),
		...props.data.map((item) => createElement(Fragment, { key: props.keyExtractor(item) }, props.renderItem({ item }))),
		props.data.length === 0 ? createElement(Fragment, { key: "empty" }, props.ListEmptyComponent) : null,
	],
	Image: part("Image"),
	Linking: { openSettings: vi.fn(async () => undefined), openURL: vi.fn(async () => undefined) },
	PanResponder: { create: (handlers: object) => ({ panHandlers: handlers }) },
	Platform: { OS: "ios" },
	Pressable: part("Pressable"),
	ScrollView: part("ScrollView"),
	Share: { share: vi.fn(async () => undefined) },
	StyleSheet: { create: (s: unknown) => s, absoluteFill: {} },
	Text: part("Text"),
	TextInput: part("TextInput"),
	useWindowDimensions: () => ({ width: 400, height: 800 }),
	View: part("View"),
};
