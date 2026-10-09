import { Effect, FileSystem } from "effect";
import { access, mkdtemp, readFile, realpath, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	createTestSerapack,
	testSerapackConfig,
} from "~test/serapack-support/fx/createTestSerapack";
import { SerapackLimits } from "~shared/SerapackLimits";
import {
	createBundledBytes,
	createCatalog,
	createNodeFileSystem,
	createPromiseGate,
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

describe("createFilesystemSerapackCatalogFx", () => {
	it("rejects a Game import in Mini without replacing the user's playable Mini package", async () => {
		const packageId = testSerapackConfig.meta.id;
		const roots = readRoots(root);
		const original = createUserBytes(packageId);
		const target = await writePackage({
			root: roots.user,
			packageId,
			bytes: original,
		});
		const source = join(root, "replacement.serapack");
		await writeFile(
			source,
			createTestSerapack({
				...testSerapackConfig,
				meta: {
					...testSerapackConfig.meta,
					runtime: "game",
				},
			}),
		);
		const catalog = await createCatalog(root, undefined, undefined, "mini");

		expect(await Effect.runPromise(Effect.result(catalog.importFx(source)))).toMatchObject({
			_tag: "Failure",
			failure: {
				cause: {
					_tag: "SerapackRuntimeIncompatibleError",
				},
			},
		});
		expect(new Uint8Array(await readFile(target))).toEqual(original);
		expect(await Effect.runPromise(catalog.readFx(packageId))).toHaveLength(1);
	});

	it("lists manually copied full games in Mini while refusing to load their resources", async () => {
		const roots = readRoots(root);
		await writePackage({
			root: roots.bundled,
			packageId: "mini",
			filename: "game.serapack",
			bytes: createBundledBytes("mini"),
		});
		await writePackage({
			root: roots.user,
			packageId: "full",
			bytes: createTestSerapack(
				{
					...testSerapackConfig,
					meta: {
						...testSerapackConfig.meta,
						runtime: "game",
					},
				},
				"full",
			),
		});
		const catalog = await createCatalog(root, undefined, undefined, "mini");
		expect(await Effect.runPromise(catalog.listFx)).toEqual([
			expect.objectContaining({
				packageId: "mini",
				runtime: "mini",
			}),
			expect.objectContaining({
				packageId: "full",
				runtime: "game",
			}),
		]);
		expect(await Effect.runPromise(catalog.readFx("full"))).toEqual([]);
		expect(await Effect.runPromise(catalog.readFx("mini"))).toHaveLength(1);
	});

	it("discovers the fixed bundled slot and arbitrary user filenames by metadata identity", async () => {
		const roots = readRoots(root);
		await writePackage({
			root: roots.bundled,
			packageId: "serakki",
			filename: "game.serapack",
			bytes: createBundledBytes("serakki"),
		});
		await writePackage({
			root: roots.user,
			packageId: "package.manual",
			filename: "my download %bad.serapack",
			bytes: createUserBytes("package.manual"),
		});
		await writeFile(join(roots.user, "descriptor.json"), "not catalog authority");

		const catalog = await createCatalog(root);

		expect(await Effect.runPromise(catalog.listFx)).toEqual([
			readFileRecord({
				packageId: "serakki",
				source: "bundled",
				filename: "game.serapack",
			}),
			readFileRecord({
				packageId: "package.manual",
				source: "user",
				filename: "my download %bad.serapack",
			}),
		]);
		expect(await Effect.runPromise(catalog.readFx("serakki"))).toEqual([
			expect.objectContaining({
				packageId: "serakki",
				filename: "game.serapack",
			}),
		]);
	});

	it("round-trips every admitted UTF-16 package identity without filename collisions", async () => {
		const packageIds = [
			"serakki",
			"Serakki",
			"\ud800",
			"\udc00",
			"\ufffd",
			"%ED%A0%80",
		];
		const catalog = await createCatalog(root);

		for (let index = 0; index < packageIds.length; index += 1) {
			const packageId = packageIds[index];
			const source = join(root, `source-${index}.serapack`);
			await writeFile(source, createUserBytes(packageId));
			await Effect.runPromise(catalog.importFx(source));
			const loaded = await Effect.runPromise(catalog.readFx(packageId));
			expect(loaded).toHaveLength(1);
			const resourceUrl = new URL(loaded[0]!.resources[0]!.url);
			expect(JSON.parse(resourceUrl.searchParams.get("packageId")!)).toBe(packageId);
		}

		const files = await Effect.runPromise(catalog.listFx);
		expect(new Set(files.map(({ packageId }) => packageId))).toEqual(new Set(packageIds));
		expect(new Set(files.map(({ filename }) => filename)).size).toBe(packageIds.length);
		expect(new Set(files.map(({ filename }) => filename.toLowerCase())).size).toBe(
			packageIds.length,
		);
	});

	it("prefers the user copy and reveals the untouched bundled package after removal", async () => {
		const roots = readRoots(root);
		const packageId = "serakki";
		const bundledPath = await writePackage({
			root: roots.bundled,
			packageId,
			bytes: createBundledBytes(packageId),
			filename: "game.serapack",
		});
		const userPath = await writePackage({
			root: roots.user,
			packageId,
			bytes: createUserBytes(packageId),
			filename: "renamed-user-copy.serapack",
		});
		const catalog = await createCatalog(root);
		const bundled = readFileRecord({
			packageId,
			source: "bundled",
			filename: "game.serapack",
		});
		const userOverride = readFileRecord({
			packageId,
			source: "user",
			filename: "renamed-user-copy.serapack",
			overridesBundled: true,
			isDefault: true,
		});

		expect(await Effect.runPromise(catalog.listFx)).toEqual([
			bundled,
			userOverride,
		]);
		expect(await Effect.runPromise(catalog.readFx(packageId))).toEqual([
			expect.objectContaining(bundled),
			expect.objectContaining(userOverride),
		]);

		await Effect.runPromise(catalog.removeFx(packageId));

		await expect(access(userPath)).rejects.toBeDefined();
		await expect(access(bundledPath)).resolves.toBeUndefined();
		expect(await Effect.runPromise(catalog.listFx)).toEqual([
			readFileRecord({
				packageId,
				source: "bundled",
				filename: "game.serapack",
			}),
		]);
	});

	it("publishes a replacement import at the current user Serapack filename", async () => {
		const roots = readRoots(root);
		const packageId = "replace-import";
		const target = await writePackage({
			root: roots.user,
			packageId,
			bytes: createBundledBytes(packageId),
			filename: "renamed-copy.serapack",
		});
		const replacement = createUserBytes(packageId);
		const source = join(root, "replacement.serapack");
		await writeFile(source, replacement);
		const catalog = await createCatalog(root);

		await expect(Effect.runPromise(catalog.importFx(source))).resolves.toMatchObject({
			packageId,
			version: "1.1",
			filename: "renamed-copy.serapack",
		});
		expect(new Uint8Array(await readFile(target))).toEqual(replacement);
	});

	it("rejects duplicate metadata IDs within one source before loading or mutating either file", async () => {
		const roots = readRoots(root);
		const packageId = "duplicate";
		const first = await writePackage({
			root: roots.user,
			packageId,
			filename: "first.serapack",
			bytes: createBundledBytes(packageId),
		});
		const second = await writePackage({
			root: roots.user,
			packageId,
			filename: "second.serapack",
			bytes: createUserBytes(packageId),
		});
		const catalog = await createCatalog(root);
		await expect(Effect.runPromise(catalog.listFx)).rejects.toThrow();
		await expect(Effect.runPromise(catalog.readFx(packageId))).rejects.toThrow();
		await expect(Effect.runPromise(catalog.removeFx(packageId))).rejects.toThrow();
		const source = join(root, "replacement.serapack");
		await writeFile(source, createUserBytes(packageId));
		await expect(Effect.runPromise(catalog.importFx(source))).rejects.toThrow();
		expect(new Uint8Array(await readFile(first))).toEqual(createBundledBytes(packageId));
		expect(new Uint8Array(await readFile(second))).toEqual(createUserBytes(packageId));
	});

	it("imports a new metadata identity without colliding with another package filename", async () => {
		const roots = readRoots(root);
		const original = createUserBytes("unrelated");
		const target = await writePackage({
			root: roots.user,
			packageId: "new-package",
			bytes: original,
		});
		const source = join(root, "source.serapack");
		await writeFile(source, createUserBytes("new-package"));
		const catalog = await createCatalog(root);
		const imported = await Effect.runPromise(catalog.importFx(source));
		expect(imported.packageId).toBe("new-package");
		expect(join(roots.user, imported.filename)).not.toBe(target);
		expect(new Uint8Array(await readFile(target))).toEqual(original);
		expect(
			new Set((await Effect.runPromise(catalog.listFx)).map((file) => file.packageId)),
		).toEqual(
			new Set([
				"new-package",
				"unrelated",
			]),
		);
	});

	it("revalidates removal identity after acquiring the admitted file lock", async () => {
		const roots = readRoots(root);
		const packageId = "requested";
		const target = await writePackage({
			root: roots.user,
			packageId,
			filename: "anything.serapack",
			bytes: createUserBytes(packageId),
		});
		const replacement = createUserBytes("unrelated");
		const nodeFileSystem = await createNodeFileSystem();
		let inspections = 0;
		const fileSystem = {
			...nodeFileSystem,
			exists: (path) =>
				Effect.gen(function* () {
					if (path === target) {
						inspections += 1;
						if (inspections === 2) yield* nodeFileSystem.writeFile(target, replacement);
					}
					return yield* nodeFileSystem.exists(path);
				}),
		} satisfies FileSystem.FileSystem;
		const catalog = await createCatalog(root, fileSystem);
		await expect(Effect.runPromise(catalog.removeFx(packageId))).rejects.toThrow();
		expect(new Uint8Array(await readFile(target))).toEqual(replacement);
	});

	it("isolates an oversized manually copied package before reading its payload", async () => {
		const roots = readRoots(root);
		const packageId = "oversized";
		await writePackage({
			root: roots.bundled,
			packageId,
			bytes: createBundledBytes(packageId),
		});
		const path = await writePackage({
			root: roots.user,
			packageId,
			bytes: new Uint8Array(),
		});
		await truncate(path, SerapackLimits.maxSerapackBytes + 1);
		const nodeFileSystem = await createNodeFileSystem();
		let payloadRead = false;
		const fileSystem = {
			...nodeFileSystem,
			readFile: (candidate) => {
				if (candidate === path) payloadRead = true;
				return nodeFileSystem.readFile(candidate);
			},
		} satisfies FileSystem.FileSystem;
		const catalog = await createCatalog(root, fileSystem);

		const bundled = readFileRecord({
			packageId,
			source: "bundled",
		});
		await expect(Effect.runPromise(catalog.listFx)).resolves.toEqual([
			bundled,
		]);
		await expect(Effect.runPromise(catalog.readFx(packageId))).resolves.toEqual([
			expect.objectContaining(bundled),
		]);
		expect(payloadRead).toBe(false);
	});

	it("serializes install before a concurrently admitted removal", async () => {
		const roots = readRoots(root);
		const packageId = "serialized";
		let output: string | undefined;
		const nodeFileSystem = await createNodeFileSystem();
		const publicationEntered = createPromiseGate();
		const releasePublication = createPromiseGate();
		let removeStarted = false;
		const fileSystem = {
			...nodeFileSystem,
			remove: (path, options) => {
				if (path === output) removeStarted = true;
				return nodeFileSystem.remove(path, options);
			},
			rename: (oldPath, newPath) => {
				const renameFx = nodeFileSystem.rename(oldPath, newPath);
				if (dirname(newPath) !== roots.user) return renameFx;
				output = newPath;
				publicationEntered.resolve();
				return Effect.promise(() => releasePublication.promise).pipe(
					Effect.andThen(renameFx),
				);
			},
		} satisfies FileSystem.FileSystem;
		const catalog = await createCatalog(root, fileSystem);

		const source = join(root, "serialized-source.serapack");
		await writeFile(source, createUserBytes(packageId));
		const installing = Effect.runPromise(catalog.importFx(source));
		await publicationEntered.promise;
		const removing = Effect.runPromise(catalog.removeFx(packageId));
		await new Promise<void>((resolve) => setImmediate(resolve));

		expect(removeStarted).toBe(false);
		releasePublication.resolve();
		await Promise.all([
			installing,
			removing,
		]);
		expect(removeStarted).toBe(true);
		expect(await Effect.runPromise(catalog.readFx(packageId))).toEqual([]);
	});

	it("reads one user file under the same lock as an external writer", async () => {
		const roots = readRoots(root);
		const packageId = "locked-reader";
		const output = await writePackage({
			root: roots.user,
			packageId,
			bytes: createBundledBytes(packageId),
		});
		const nodeFileSystem = await createNodeFileSystem();
		const publicationEntered = createPromiseGate();
		const releasePublication = createPromiseGate();
		let canonicalReadStarted = false;
		const fileSystem = {
			...nodeFileSystem,
			readFile: (path) => {
				if (path === output) canonicalReadStarted = true;
				return nodeFileSystem.readFile(path);
			},
			rename: (oldPath, newPath) => {
				const renameFx = nodeFileSystem.rename(oldPath, newPath);
				if (newPath !== output) return renameFx;
				publicationEntered.resolve();
				return Effect.promise(() => releasePublication.promise).pipe(
					Effect.andThen(renameFx),
				);
			},
		} satisfies FileSystem.FileSystem;
		const catalog = await createCatalog(root, fileSystem);
		const source = join(root, "locked-reader-source.serapack");
		await writeFile(source, createUserBytes(packageId));
		const writing = Effect.runPromise(catalog.importFx(source));
		await publicationEntered.promise;
		const listing = Effect.runPromise(catalog.listFx);
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(canonicalReadStarted).toBe(false);

		releasePublication.resolve();
		await writing;
		await expect(listing).resolves.toEqual([
			readFileRecord({
				packageId,
				source: "user",
			}),
		]);
	});
});
