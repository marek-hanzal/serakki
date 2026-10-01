import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { InstallationStorage } from "~electron/main/serapack/createInstallationStorageFx";
import {
	atTimeFx,
	createStorageFx,
	dayMs,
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

describe("Installation inspection budget", () => {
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
});
