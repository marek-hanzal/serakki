import { spawn } from "node:child_process";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { InstallationStorage } from "~electron/main/serapack/createInstallationStorageFx";
import {
	atTimeFx,
	createStorageFx,
	currentHash,
	dayMs,
	existsFn,
	oldHash,
	packageId,
	writeInstallationFn,
} from "./createInstallationStorageFx.test/fixture";

let root: string;
let storage: InstallationStorage | undefined;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-maintenance-"));
});
afterEach(async () => {
	await Effect.runPromise(storage?.closeFx() ?? Effect.void);
	storage = undefined;
	await rm(root, {
		recursive: true,
		force: true,
	});
});
const sweepFx = (now: number) => {
	if (storage === undefined) throw new Error("Missing test storage.");
	return Effect.runPromise(atTimeFx(storage.runMaintenanceFx(), now));
};

describe("createInstallationStorageFx", () => {
	it("admits at most four expensive installation candidates in one maintenance pass", async () => {
		const hashes = new Set(
			Array.from(
				{
					length: 9,
				},
				(_, index) => index.toString(16).repeat(64),
			),
		);
		let catalogReads = 0;
		storage = await Effect.runPromise(
			createStorageFx(root, () =>
				Effect.sync(() => {
					catalogReads += 1;
					return hashes;
				}),
			),
		);
		for (const hash of hashes) await writeInstallationFn(root, hash, 0);
		const result = await sweepFx(2 * dayMs);
		expect(result.inspected).toBeLessThanOrEqual(32);
		expect(result.removed).toBe(0);
		expect(catalogReads).toBe(4);
	});

	it("restarts grace for an empty retirement stamp left by an interrupted write", async () => {
		storage = await Effect.runPromise(createStorageFx(root));
		const path = await writeInstallationFn(root, oldHash, 0);
		await writeFile(join(path, ".retired-at"), "");
		await sweepFx(2 * dayMs);
		expect(await existsFn(path)).toBe(true);
		expect(await readFile(join(path, ".retired-at"), "utf8")).toBe(String(2 * dayMs));
		await sweepFx(3 * dayMs - 1);
		expect(await existsFn(path)).toBe(true);
		await sweepFx(3 * dayMs);
		expect(await existsFn(path)).toBe(false);
	});

	it("recovers truncated dead-process ownership and abandoned extraction staging", async () => {
		storage = await Effect.runPromise(createStorageFx(root));
		const child = spawn(
			process.execPath,
			[
				"-e",
				"process.exit(0)",
			],
			{
				stdio: "ignore",
			},
		);
		await new Promise<void>((completeFn, rejectFn) => {
			child.once("exit", () => completeFn());
			child.once("error", rejectFn);
		});
		if (child.pid === undefined) throw new Error("Expected child process identity.");
		const deadMarker = join(root, ".owners", `${child.pid}.${randomUUID()}.json`);
		await writeFile(deadMarker, "{");
		const packageRoot = join(root, encodeGameProjectFileStemFn(packageId));
		await mkdir(packageRoot);
		const pending = join(packageRoot, `.${oldHash}.${randomUUID()}.pending`);
		await mkdir(pending);
		await writeFile(join(pending, "partial-resource"), "pending");
		await sweepFx(Date.now() + 2 * dayMs);
		await expect(readFile(deadMarker)).rejects.toBeDefined();
		await expect(readFile(join(pending, "partial-resource"))).rejects.toBeDefined();
	});

	it("starts retirement after loss of references and retains the full grace period", async () => {
		storage = await Effect.runPromise(createStorageFx(root));
		const retired = await writeInstallationFn(root);
		const current = await writeInstallationFn(root, currentHash, 0);
		await sweepFx(dayMs);
		expect(await readFile(join(retired, ".retired-at"), "utf8")).toBe(String(dayMs));
		await expect(readFile(join(current, ".retired-at"))).rejects.toBeDefined();
		await sweepFx(2 * dayMs - 1);
		expect(await existsFn(retired)).toBe(true);
		const result = await sweepFx(2 * dayMs);
		expect(result.removed).toBe(1);
		expect(result.estimatedBytesRemoved).toBe(16);
		expect(await existsFn(current)).toBe(true);
		expect(await existsFn(retired)).toBe(false);
	});

	it("keeps exact leases, binds release to its sender, and restarts grace after release", async () => {
		storage = await Effect.runPromise(createStorageFx(root));
		const path = await writeInstallationFn(root, oldHash, 0);
		const lease = await Effect.runPromise(
			storage.withStorageFx(storage.pinFx("renderer-a", packageId, oldHash)),
		);
		await Effect.runPromise(
			storage.releaseFx("renderer-b", [
				lease,
			]),
		);
		const markerName = (await readdir(join(root, ".owners")))[0];
		if (markerName === undefined) throw new Error("Expected process lease marker.");
		// A disk projection cannot replace the current process's live lease authority.
		await writeFile(
			join(root, ".owners", markerName),
			JSON.stringify({
				pid: process.pid,
				paths: [],
			}),
		);
		await sweepFx(3 * dayMs);
		expect(await existsFn(path)).toBe(true);
		await expect(readFile(join(path, ".retired-at"))).rejects.toBeDefined();
		await Effect.runPromise(storage.releaseConsumerFx("renderer-a"));
		await Effect.runPromise(
			storage.releaseFx("renderer-a", [
				lease,
			]),
		);
		await sweepFx(3 * dayMs);
		expect(await readFile(join(path, ".retired-at"), "utf8")).toBe(String(3 * dayMs));
		await sweepFx(4 * dayMs);
		expect(await existsFn(path)).toBe(false);
	});

	it("rechecks catalog truth at deletion and retains a newly current installation", async () => {
		let reads = 0;
		storage = await Effect.runPromise(
			createStorageFx(root, () =>
				Effect.sync(
					() =>
						new Set(
							++reads === 1
								? []
								: [
										oldHash,
									],
						),
				),
			),
		);
		const path = await writeInstallationFn(root, oldHash, 0);
		await sweepFx(2 * dayMs);
		expect(reads).toBe(2);
		expect(await existsFn(path)).toBe(true);
		await expect(readFile(join(path, ".retired-at"))).rejects.toBeDefined();
	});

	it("protects every installation while a foreign live native owner exists", async () => {
		storage = await Effect.runPromise(createStorageFx(root));
		const path = await writeInstallationFn(root, oldHash, 0);
		const foreignMarker = join(root, ".owners", `${process.pid}.${randomUUID()}.json`);
		await writeFile(
			foreignMarker,
			JSON.stringify({
				pid: process.pid,
				paths: [],
			}),
		);
		expect((await sweepFx(3 * dayMs)).removed).toBe(0);
		expect(await existsFn(path)).toBe(true);
		await rm(foreignMarker);
		await sweepFx(3 * dayMs);
		expect(await existsFn(path)).toBe(false);
	});

	it("blocks unknown ownership and preserves unknown and symbolic-link targets", async () => {
		storage = await Effect.runPromise(createStorageFx(root));
		const path = await writeInstallationFn(root, oldHash, 0);
		const marker = join(root, ".owners", "unknown.json");
		await writeFile(marker, "{}");
		await expect(sweepFx(3 * dayMs)).rejects.toThrow("Unrecognized installation owner marker");
		expect(await existsFn(path)).toBe(true);
		await rm(marker);
		const external = join(root, "unrecognized");
		await mkdir(external);
		await writeFile(join(external, "keep.txt"), "keep");
		await symlink(
			external,
			join(root, `.import-${randomUUID()}`),
			process.platform === "win32" ? "junction" : "dir",
		);
		await sweepFx(3 * dayMs);
		expect(await readFile(join(external, "keep.txt"), "utf8")).toBe("keep");
	});

	it("bounds traversal and removal while recognizing abandoned staging exactly", async () => {
		storage = await Effect.runPromise(createStorageFx(root));
		for (let index = 0; index < 9; index += 1)
			await mkdir(join(root, `.import-${randomUUID()}`));
		await mkdir(join(root, ".import-unknown"));
		const now = Date.now() + 2 * dayMs;
		const result = await sweepFx(now);
		expect(result.inspected).toBeLessThanOrEqual(32);
		expect(result.removed).toBe(4);
		expect((await readdir(root)).filter((name) => name.startsWith(".import-")).length).toBe(6);
		await sweepFx(now);
		await sweepFx(now);
		expect(await readdir(root)).toContain(".import-unknown");
	});

	it("retains the process marker on close while consumer leases remain", async () => {
		storage = await Effect.runPromise(createStorageFx(root));
		await writeInstallationFn(root);
		await Effect.runPromise(storage.pinFx("renderer-a", packageId, oldHash));
		await Effect.runPromise(storage.closeFx());
		expect(await readdir(join(root, ".owners"))).toHaveLength(1);
		await Effect.runPromise(storage.releaseConsumerFx("renderer-a"));
		await Effect.runPromise(storage.closeFx());
		expect(await readdir(join(root, ".owners"))).toHaveLength(0);
	});
});
