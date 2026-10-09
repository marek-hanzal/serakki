import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Fiber, Semaphore } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { InstallationStorage } from "~electron/main/serapack/createInstallationStorageFx";
import {
	atTimeFx,
	createStorageFx,
	dayMs,
	packageId,
	existsFn,
	oldHash,
	writeInstallationFn,
} from "./createInstallationStorageFx.test/fixture";

const fault = vi.hoisted(() => {
	const state: {
		partial: boolean;
		waitFn: (() => Promise<void>) | undefined;
		unlinkRetirementOnce: boolean;
	} = {
		partial: false,
		waitFn: undefined,
		unlinkRetirementOnce: false,
	};
	return state;
});
vi.mock("node:fs/promises", async (importOriginal) => {
	const actual = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...actual,
		unlink: async (...args: Parameters<typeof actual.unlink>) => {
			if (fault.unlinkRetirementOnce && String(args[0]).endsWith(".retired-at")) {
				fault.unlinkRetirementOnce = false;
				throw Object.assign(new Error("Synthetic retirement unlink failure."), {
					code: "EACCES",
				});
			}
			return actual.unlink(...args);
		},
		rm: async (...args: Parameters<typeof actual.rm>) => {
			if (String(args[0]).includes(".reclaim-")) {
				if (fault.waitFn !== undefined) await fault.waitFn();
				if (fault.partial) {
					await actual.unlink(join(String(args[0]), "installation.json"));
					throw Object.assign(
						new Error("Synthetic sharing violation after partial native removal."),
						{
							code: "EBUSY",
						},
					);
				}
			}
			return actual.rm(...args);
		},
	};
});

let root: string;
let storage: InstallationStorage;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-maintenance-failure-"));
	storage = await Effect.runPromise(createStorageFx(root));
});
afterEach(async () => {
	fault.partial = false;
	fault.waitFn = undefined;
	fault.unlinkRetirementOnce = false;
	await Effect.runPromise(storage.closeFx());
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("installation retirement failure boundaries", () => {
	it("publishes no lease after a failed retirement unlink and reclaims after retry and release", async () => {
		const path = await writeInstallationFn(root, oldHash, 0);
		fault.unlinkRetirementOnce = true;
		await expect(
			Effect.runPromise(storage.pinFx("renderer-a", packageId, oldHash)),
		).rejects.toThrow("Synthetic retirement unlink failure.");
		const markerName = (await readdir(join(root, ".owners")))[0];
		if (markerName === undefined) throw new Error("Expected process lease marker.");
		expect(JSON.parse(await readFile(join(root, ".owners", markerName), "utf8"))).toEqual({
			pid: process.pid,
			paths: [],
		});
		expect(await readFile(join(path, ".retired-at"), "utf8")).toBe("0");

		const lease = await Effect.runPromise(storage.pinFx("renderer-a", packageId, oldHash));
		await expect(readFile(join(path, ".retired-at"))).rejects.toBeDefined();
		await Effect.runPromise(
			storage.releaseFx("renderer-a", [
				lease,
			]),
		);
		await Effect.runPromise(atTimeFx(storage.runMaintenanceFx(), 2 * dayMs));
		expect(await readFile(join(path, ".retired-at"), "utf8")).toBe(String(2 * dayMs));
		const reclaimed = await Effect.runPromise(atTimeFx(storage.runMaintenanceFx(), 3 * dayMs));
		expect(reclaimed.removed).toBe(1);
		expect(await existsFn(path)).toBe(false);
	});

	it("retries a partially deleted installation through its reserved quarantine identity", async () => {
		const path = await writeInstallationFn(root, oldHash, 0);
		fault.partial = true;
		const failed = await Effect.runPromise(atTimeFx(storage.runMaintenanceFx(), 2 * dayMs));
		expect(failed.failures).toBe(1);
		expect(await existsFn(path)).toBe(false);
		const quarantine = (await readdir(root)).find((name) => name.startsWith(".reclaim-"));
		expect(quarantine).toBeDefined();
		await expect(readFile(join(root, quarantine!, "installation.json"))).rejects.toBeDefined();
		fault.partial = false;
		await Effect.runPromise(atTimeFx(storage.runMaintenanceFx(), 2 * dayMs));
		await Effect.runPromise(atTimeFx(storage.runMaintenanceFx(), 2 * dayMs));
		expect((await readdir(root)).some((name) => name.startsWith(".reclaim-"))).toBe(false);
	});

	it("lets foreground acquisition enter while interrupted quarantine removal settles", async () => {
		await Effect.runPromise(storage.closeFx());
		const operations = await Effect.runPromise(Semaphore.make(1));
		storage = await Effect.runPromise(
			createStorageFx(root, () => Effect.succeed(new Set<string>()), operations),
		);
		await writeInstallationFn(root, oldHash, 0);
		let enterFn!: () => void;
		const entered = new Promise<void>((completeFn) => {
			enterFn = completeFn;
		});
		let finishFn!: () => void;
		const finish = new Promise<void>((completeFn) => {
			finishFn = completeFn;
		});
		fault.waitFn = async () => {
			enterFn();
			await finish;
		};
		const cleanup = Effect.runFork(atTimeFx(storage.runMaintenanceFx(), 2 * dayMs));
		await entered;
		let interruptionSettled = false;
		const interrupt = Effect.runPromise(Fiber.interrupt(cleanup)).then(() => {
			interruptionSettled = true;
		});
		try {
			const lease = await Effect.runPromise(
				operations.withPermits(1)(
					storage.withStorageFx(
						Effect.gen(function* () {
							yield* Effect.promise(() => writeInstallationFn(root));
							return yield* storage.pinFx("foreground", packageId, oldHash);
						}),
					),
				),
			);
			expect(typeof lease).toBe("string");
			expect(interruptionSettled).toBe(false);
			expect(
				await existsFn(join(root, encodeGameProjectFileStemFn(packageId), oldHash)),
			).toBe(true);
			await Effect.runPromise(
				storage.releaseFx("foreground", [
					lease,
				]),
			);
		} finally {
			finishFn();
			await interrupt;
		}
		expect((await readdir(root)).some((name) => name.startsWith(".reclaim-"))).toBe(false);
	});

	it("preserves an installation when catalog inspection fails and retries after recovery", async () => {
		await Effect.runPromise(storage.closeFx());
		let broken = true;
		storage = await Effect.runPromise(
			createStorageFx(root, () =>
				broken
					? Effect.fail(new Error("Catalog is not readable."))
					: Effect.succeed(new Set<string>()),
			),
		);
		const path = await writeInstallationFn(root, oldHash, 0);
		expect(
			(await Effect.runPromise(atTimeFx(storage.runMaintenanceFx(), 2 * dayMs))).failures,
		).toBe(1);
		expect(await existsFn(path)).toBe(true);
		broken = false;
		await Effect.runPromise(atTimeFx(storage.runMaintenanceFx(), 2 * dayMs));
		expect(await existsFn(path)).toBe(false);
	});
});
