/** react-dom ships no types and `@types/react-dom` isn't installed: the one function the tests use. */
declare module "react-dom/server" {
	export function renderToStaticMarkup(node: import("react").ReactNode): string;
}
