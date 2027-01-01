import { describe, expect, it } from "vitest";

import { BACKUP_SCHEMA, buildBackup, parseBackup, planRestore } from "@/lib/backup";

const src = {
	dex: new Set(["lady", "hcat"]),
	catchLog: [
		{ id: "lady", at: 1000, lat: 50, lng: 19, photoUri: "file:///x.jpg" },
		{ id: "hcat", at: 2000 },
	],
	questClaims: [
		{ id: "q2", at: 5 },
		{ id: "q2", at: 200_000_000 },
	],
	persona: "larva" as const,
	language: "pl" as const,
	profile: { name: "Ola", minConfidence: 50, hapticsOn: false },
	activeRegion: "eu-ce",
	backendUserId: "user-1234567890",
	backendSecret: "s".repeat(64),
};

describe("backup file", () => {
	it("round-trips, drops photos, and leaves the online key out unless asked", () => {
		const plain = JSON.parse(JSON.stringify(buildBackup(src, { includeIdentity: false })));
		expect(plain.identity).toBeUndefined();
		expect(JSON.stringify(plain)).not.toContain("file:///");
		expect(parseBackup(JSON.stringify(plain))).toMatchObject({
			schema: BACKUP_SCHEMA,
			dex: ["hcat", "lady"],
			language: "pl",
		});
		const withKey = parseBackup(JSON.stringify(buildBackup(src, { includeIdentity: true })));
		expect(withKey?.identity?.userId).toBe("user-1234567890");
	});

	it("reads backups from before quests reset, and writes files those versions can still read", () => {
		const file = JSON.parse(JSON.stringify(buildBackup(src, { includeIdentity: false })));
		expect(file).toMatchObject({ questProgress: {}, questCompletedAt: {}, questClaimedAt: { q2: 200_000_000 } });
		const { questClaims: _, ...old } = file;
		const parsed = parseBackup(
			JSON.stringify({ ...old, questCompletedAt: { q1: 5, q2: 6 }, questClaimedAt: { q1: 8 } }),
		);
		expect(parsed?.questClaims).toEqual([
			{ id: "q1", at: 8 },
			{ id: "q2", at: 6 },
		]);
		expect(parseBackup(JSON.stringify({ ...file, questClaims: [{ id: "q1", at: "x" }] }))).toBeNull();
	});

	it("rejects files that are not a valid backup", () => {
		expect(parseBackup("not json")).toBeNull();
		expect(parseBackup('{"schema":"other"}')).toBeNull();
		const ok = JSON.parse(JSON.stringify(buildBackup(src, { includeIdentity: false })));
		expect(parseBackup(JSON.stringify({ ...ok, dex: ["bad id!"] }))).toBeNull();
		expect(parseBackup(JSON.stringify({ ...ok, catchLog: [{ id: "lady", at: "x" }] }))).toBeNull();
		expect(parseBackup(JSON.stringify({ ...ok, language: "xx" }))).toBeNull();
		expect(parseBackup(JSON.stringify({ ...ok, identity: { userId: "short", secret: "x" } }))).toBeNull();
	});
});

describe("planRestore", () => {
	const backup = parseBackup(JSON.stringify(buildBackup(src, { includeIdentity: true })))!;
	const empty = {
		dex: new Set<string>(),
		catchLog: [],
		questClaims: [],
		persona: "snail" as const,
		language: "en" as const,
		profile: { name: "you", minConfidence: 33, hapticsOn: true },
		activeRegion: null,
		backendUserId: "fresh-device-id-1",
		backendSecret: "f".repeat(64),
		online: { hasData: false },
		installedRegions: [] as string[],
	};

	it("restores onto a fresh install, adopting the online identity and asking for the region pack", () => {
		const { patch, summary } = planRestore(empty, backup);
		expect(summary).toEqual({ species: 2, catches: 2, adoptedIdentity: true, needsRegion: "eu-ce" });
		expect(patch.backendUserId).toBe("user-1234567890");
		expect((patch.dex as Set<string>).has("lady")).toBe(true);
	});

	it("merges instead of replacing: keeps newer local catches and quest claims", () => {
		const cur = {
			...empty,
			dex: new Set(["stag"]),
			catchLog: [{ id: "stag", at: 3000 }],
			questClaims: [{ id: "q1", at: 7 }],
			installedRegions: ["eu-ce"],
		};
		const { patch, summary } = planRestore(cur, backup);
		expect(summary.catches).toBe(3);
		expect((patch.dex as Set<string>).has("stag")).toBe(true);
		expect(patch.questClaims).toEqual([{ id: "q1", at: 7 }, ...src.questClaims]);
		expect(summary.needsRegion).toBeNull();
	});

	it("never swaps the identity of a phone that already has online data", () => {
		const { patch, summary } = planRestore({ ...empty, online: { hasData: true } }, backup);
		expect(summary.adoptedIdentity).toBe(false);
		expect(patch.backendUserId).toBeUndefined();
	});
});

describe("backup: self-named catches", () => {
	it("keeps when a library photo was taken, also when that isn't known", () => {
		const catchLog = [
			{ id: "lady", at: 1000, takenAt: 500 },
			{ id: "hcat", at: 2000, takenAt: null },
			{ id: "lady", at: 3000, again: true as const },
		];
		const back = parseBackup(JSON.stringify(buildBackup({ ...src, catchLog }, { includeIdentity: false })))!;
		expect(back.catchLog).toEqual(catchLog);
	});

	it("keeps source: manual through export and restore, and drops an unknown source", () => {
		const b = buildBackup(
			{
				...src,
				catchLog: [
					{ id: "lady", at: 1000, source: "manual" },
					{ id: "hcat", at: 2000 },
				],
			},
			{ includeIdentity: false },
		);
		const back = parseBackup(JSON.stringify(b))!;
		expect(back.catchLog).toEqual([
			{ id: "lady", at: 1000, source: "manual" },
			{ id: "hcat", at: 2000 },
		]);
		const forged = JSON.parse(JSON.stringify(b));
		forged.catchLog[0].takenAt = "yesterday";
		expect(parseBackup(JSON.stringify(forged))).toBeNull();
		delete forged.catchLog[0].takenAt;
		forged.catchLog[1].source = "admin";
		expect(parseBackup(JSON.stringify(forged))!.catchLog[1]).toEqual({ id: "hcat", at: 2000 });
	});
});
