import { ByteSize, Effect } from "effect";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	createBundledBytes,
	createCatalog,
	createNodeFileSystem,
	createUserBytes,
	readFileRecord,
	readRoots,
	writePackage,
} from "./createFilesystemSerapackCatalogFx.test/fixture";

let root = "";
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-serapacks-")));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("Serapack catalog budget admission", () => {
	it("admits a package larger than the former per-root budget through the default catalog", async () => {
		const roots = readRoots(root);
		const packageId = "large-artwork";
		const packagePath = await writePackage({
			root: roots.bundled,
			packageId,
			bytes: createBundledBytes(packageId),
		});
		const fileSystem = await createNodeFileSystem();
		const inspectedPaths: string[] = [];
		// The scan owns metadata admission; keep actual codec/provenance reads small and real.
		const catalog = await createCatalog(root, {
			...fileSystem,
			stat: (path) =>
				fileSystem.stat(path).pipe(
					Effect.map((info) => {
						if (path !== packagePath) return info;
						inspectedPaths.push(path);
						return {
							...info,
							size: ByteSize.bytes(300 * 1024 * 1024),
						};
					}),
				),
		});

		expect(await Effect.runPromise(catalog.listFx)).toEqual([
			readFileRecord({
				packageId,
				source: "bundled",
			}),
		]);
		expect(inspectedPaths).toContain(packagePath);
	});

	it("uses the same aggregate-budget eligibility for listing and exact reads", async () => {
		const roots = readRoots(root);
		const packageId = "target";
		const bundledBytes = createBundledBytes(packageId);
		const firstUserBytes = createUserBytes("aaa");
		const targetUserBytes = createUserBytes(packageId);
		await Promise.all([
			writePackage({
				root: roots.bundled,
				packageId,
				bytes: bundledBytes,
			}),
			writePackage({
				root: roots.user,
				packageId: "aaa",
				bytes: firstUserBytes,
			}),
			writePackage({
				root: roots.user,
				packageId,
				bytes: targetUserBytes,
			}),
		]);
		const rootBudget = Math.max(bundledBytes.byteLength, firstUserBytes.byteLength) + 1;
		const catalog = await createCatalog(root, undefined, rootBudget * 2);
		const bundled = readFileRecord({
			packageId,
			source: "bundled",
		});

		await expect(Effect.runPromise(catalog.listFx)).resolves.toEqual([
			bundled,
			readFileRecord({
				packageId: "aaa",
				source: "user",
			}),
		]);
		await expect(Effect.runPromise(catalog.readFx(packageId))).resolves.toEqual([
			expect.objectContaining(bundled),
		]);
	});
});
