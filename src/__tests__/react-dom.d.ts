/** react-dom ships no types and `@types/react-dom` isn't installed: the few functions the tests use. */
declare module "react-dom/server" {
	export function renderToStaticMarkup(node: import("react").ReactNode): string;
}

declare module "react-dom/client" {
	export function createRoot(container: object): {
		render(node: import("react").ReactNode): void;
		unmount(): void;
	};
}
