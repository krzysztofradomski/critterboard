import { Children, type ReactNode } from "react";

/** True when `children` is only text, such as `←` or `✨ {label}`, which React Native must render inside a <Text>. */
export function isTextOnly(children: ReactNode): boolean {
	const parts = Children.toArray(children);
	return parts.length > 0 && parts.every((c) => typeof c === "string" || typeof c === "number");
}
