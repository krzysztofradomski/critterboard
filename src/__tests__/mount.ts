import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

const ignore = () => undefined;
const page = { nodeType: 9, addEventListener: ignore, removeEventListener: ignore, activeElement: null };

/**
 * Runs components for real (state, effects, cleanup) without a browser. react-dom needs a document
 * only to create elements, so the React Native parts have to be mocked to draw none: a `View` that
 * returns its children, a `Text` that returns null.
 */
export async function mount(node: ReactNode): Promise<{
	update: (next: ReactNode) => Promise<void>;
	unmount: () => Promise<void>;
}> {
	Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, window: globalThis, HTMLIFrameElement: class {} });
	const root = createRoot({
		nodeType: 1,
		nodeName: "DIV",
		tagName: "DIV",
		textContent: "",
		ownerDocument: page,
		addEventListener: ignore,
		removeEventListener: ignore,
	});
	const update = (next: ReactNode) => change(() => root.render(next));
	await update(node);
	return { update, unmount: () => change(() => root.unmount()) };
}

/** Do something that changes what is mounted, and wait until React has caught up. */
export async function change(work: () => unknown): Promise<void> {
	await act(async () => {
		await work();
	});
}

function HookHost<P, T>({ hook, input, result }: { hook: (input: P) => T; input: P; result: { now?: T } }) {
	result.now = hook(input);
	return null;
}

/** Mount a component that only calls this hook; `now` is what the hook last returned. */
export async function mountHook<P, T>(hook: (input: P) => T, input: P) {
	const result = {} as { now: T }; // set by the first render, which mount() waits for
	const host = (next: P) => createElement(HookHost<P, T>, { hook, input: next, result });
	const { update, unmount } = await mount(host(input));
	return Object.assign(result, { update: (next: P) => update(host(next)), unmount });
}
