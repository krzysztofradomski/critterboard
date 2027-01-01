// The few Node APIs the tests, tools and config plugins use (they run on Node).
// ponytail: not @types/node, whose globals would leak into the React Native app's types.
declare module "node:fs" {
	export function existsSync(path: string): boolean;
	export function readdirSync(path: string, options: { recursive: true }): string[];
	export function readFileSync(path: string): Uint8Array;
	export function readFileSync(path: string, encoding: "utf8"): string;
	export function statSync(path: string): { size: number };
	export function mkdirSync(path: string, options: { recursive: true }): void;
	export function writeFileSync(path: string, text: string): void;
}

declare module "node:child_process" {
	export function execFileSync(file: string, args: string[], options: { cwd: string; stdio: "inherit" }): void;
}

declare module "node:path" {
	export function join(...parts: string[]): string;
}

declare module "node:crypto" {
	export function createHash(algorithm: string): { update(data: Uint8Array): { digest(encoding: "hex"): string } };
}

declare module "node:sqlite" {
	export type SqlValue = string | number | null;
	export class DatabaseSync {
		constructor(path: string);
		exec(sql: string): void;
		prepare(sql: string): {
			all(...values: SqlValue[]): Record<string, SqlValue>[];
			run(...values: SqlValue[]): { changes: number };
		};
	}
}
