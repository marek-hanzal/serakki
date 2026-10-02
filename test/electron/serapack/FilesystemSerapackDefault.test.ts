import { Effect } from "effect";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readDefaultPackageIdFx } from "~/serapack-catalog/fx/readDefaultPackageIdFx";
import {
	createBundledBytes,
	createCatalog,
	createUserBytes,
	readRoots,
	writePackage,
} from "./createFilesystemSerapackCatalogFx.test/fixture";

let root = "";
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-default-slot-")));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("bundled default slot", () => {
	it("keeps the default identity when a companion and arbitrary-filename user overrides are present", async () => {
		const roots = readRoots(root);
		for (const entry of [
			{
				root: roots.bundled,
				packageId: "metadata-owned-game",
				filename: "game.serapack",
				bytes: createBundledBytes("metadata-owned-game"),
			},
			{
				root: roots.bundled,
				packageId: "companion-mini",
				filename: "aaa-mini.serapack",
				bytes: createBundledBytes("companion-mini"),
			},
			{
				root: roots.user,
				packageId: "metadata-owned-game",
				filename: "download %custom.serapack",
				bytes: createUserBytes("metadata-owned-game"),
			},
			{
				root: roots.user,
				packageId: "companion-mini",
				filename: "game.serapack",
				bytes: createUserBytes("companion-mini"),
			},
		])
			await writePackage(entry);
		const catalog = await createCatalog(root);
		const files = await Effect.runPromise(catalog.listFx);
		expect(files.filter((file) => file.isDefault).map(({ packageId }) => packageId)).toEqual([
			"metadata-owned-game",
			"metadata-owned-game",
		]);
		expect(
			await Effect.runPromise(
				readDefaultPackageIdFx({
					candidates: files,
				}),
			),
		).toBe("metadata-owned-game");
		const main = await Effect.runPromise(catalog.readFx("metadata-owned-game"));
		expect(main).toHaveLength(2);
		expect(main.every((file) => file.isDefault === true)).toBe(true);
		const mini = await Effect.runPromise(catalog.readFx("companion-mini"));
		expect(mini).toHaveLength(2);
		expect(mini.every((file) => file.isDefault === false)).toBe(true);
		expect(mini[1]).toMatchObject({
			overridesBundled: true,
			config: {
				meta: {
					id: "companion-mini",
					runtime: "mini",
				},
			},
		});
		expect(mini[1]?.resources.length).toBeGreaterThan(0);
	});

	it("keeps a missing default repairable while the companion remains playable", async () => {
		const roots = readRoots(root);
		await writePackage({
			root: roots.bundled,
			packageId: "companion-mini",
			filename: "serakki-mini.serapack",
			bytes: createBundledBytes("companion-mini"),
		});
		const catalog = await createCatalog(root);
		const files = await Effect.runPromise(catalog.listFx);
		expect(
			await Effect.runPromise(
				readDefaultPackageIdFx({
					candidates: files,
				}),
			),
		).toBeNull();
		expect(await Effect.runPromise(catalog.readFx("companion-mini"))).toEqual([
			expect.objectContaining({
				packageId: "companion-mini",
				isDefault: false,
			}),
		]);
	});

	it("projects a newly imported exact default override without promoting companion overrides", async () => {
		const roots = readRoots(root);
		await writePackage({
			root: roots.bundled,
			packageId: "metadata-owned-game",
			filename: "game.serapack",
			bytes: createBundledBytes("metadata-owned-game"),
		});
		await writePackage({
			root: roots.bundled,
			packageId: "companion-mini",
			filename: "serakki-mini.serapack",
			bytes: createBundledBytes("companion-mini"),
		});
		const catalog = await createCatalog(root);
		for (const packageId of [
			"metadata-owned-game",
			"companion-mini",
		]) {
			const source = join(root, "selected.serapack");
			await writeFile(source, createUserBytes(packageId));
			expect(await Effect.runPromise(catalog.importFx(source))).toMatchObject({
				packageId,
				overridesBundled: true,
				isDefault: packageId === "metadata-owned-game",
			});
		}
	});
});
