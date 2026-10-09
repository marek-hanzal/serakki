import { Effect, Fiber, FileSystem, PlatformError } from "effect";
import { copyFile, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestSerapack } from "~test/serapack-support/fx/createTestSerapack";
import {
	createCatalog,
	createNodeFileSystem,
	createPromiseGate,
	readRoots,
	writePackage,
} from "./createFilesystemSerapackCatalogFx.test/fixture";

let root = "";

beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-import-publication-")));
});

afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("Filesystem Serapack import publication", () => {
	it.each([
		"copy",
		"rename",
	] as const)(
		"preserves the exact installed archive and load when replacement %s fails",
		async (failure) => {
			const packageId = "package:replacement";
			const roots = readRoots(root);
			const original = createTestSerapack(undefined, packageId, "1.0");
			const replacement = createTestSerapack(undefined, packageId, "1.1");
			const filename = "manual-download.serapack";
			const target = await writePackage({
				root: roots.user,
				packageId,
				filename,
				bytes: original,
			});
			const source = join(root, "replacement.serapack");
			await writeFile(source, replacement);
			const native = await createNodeFileSystem();
			let faulted = false;
			const fileSystem = {
				...native,
				copyFile: (from, to) =>
					failure !== "copy" || dirname(to) !== roots.user
						? native.copyFile(from, to)
						: Effect.gen(function* () {
								faulted = true;
								yield* native.writeFile(to, replacement.slice(0, 16));
								return yield* Effect.fail(
									PlatformError.systemError({
										_tag: "Unknown",
										module: "FileSystem",
										method: "copyFile",
										pathOrDescriptor: to,
										description:
											"Copy failed after writing a partial destination.",
									}),
								);
							}),
				rename: (from, to) => {
					if (failure !== "rename" || to !== target) return native.rename(from, to);
					faulted = true;
					return Effect.fail(
						PlatformError.systemError({
							_tag: "Unknown",
							module: "FileSystem",
							method: "rename",
							pathOrDescriptor: to,
							description: "Publication rename failed.",
						}),
					);
				},
			} satisfies FileSystem.FileSystem;
			const catalog = await createCatalog(root, fileSystem);
			const listedBefore = await Effect.runPromise(catalog.listFx);
			const loadedBefore = await Effect.runPromise(catalog.readFx(packageId));
			expect(loadedBefore).toHaveLength(1);

			const result = await Effect.runPromise(Effect.result(catalog.importFx(source)));

			expect(result._tag).toBe("Failure");
			expect(faulted).toBe(true);
			expect(new Uint8Array(await readFile(target))).toEqual(original);
			expect(await readdir(roots.user)).toEqual([
				filename,
			]);
			expect(await Effect.runPromise(catalog.listFx)).toEqual(listedBefore);
			expect(await Effect.runPromise(catalog.readFx(packageId))).toEqual(loadedBefore);
			expect(
				(await readdir(join(root, "installed"))).filter((entry) =>
					entry.startsWith(".import-"),
				),
			).toEqual([]);
		},
	);

	it("does not publish a partial archive when the first import copy fails", async () => {
		const packageId = "package:first-import";
		const roots = readRoots(root);
		const bytes = createTestSerapack(undefined, packageId, "1.0");
		const source = join(root, "source.serapack");
		await writeFile(source, bytes);
		const native = await createNodeFileSystem();
		let faulted = false;
		const fileSystem = {
			...native,
			copyFile: (from, to) =>
				dirname(to) !== roots.user
					? native.copyFile(from, to)
					: Effect.gen(function* () {
							faulted = true;
							yield* native.writeFile(to, bytes.slice(0, 16));
							return yield* Effect.fail(
								PlatformError.systemError({
									_tag: "Unknown",
									module: "FileSystem",
									method: "copyFile",
									pathOrDescriptor: to,
									description: "Copy failed after writing a partial destination.",
								}),
							);
						}),
		} satisfies FileSystem.FileSystem;
		const catalog = await createCatalog(root, fileSystem);
		expect(await Effect.runPromise(catalog.listFx)).toEqual([]);

		const result = await Effect.runPromise(Effect.result(catalog.importFx(source)));

		expect(result._tag).toBe("Failure");
		expect(faulted).toBe(true);
		expect(await readdir(roots.user)).toEqual([]);
		expect(await Effect.runPromise(catalog.listFx)).toEqual([]);
		expect(await Effect.runPromise(catalog.readFx(packageId))).toEqual([]);
		expect(
			(await readdir(join(root, "installed"))).filter((entry) =>
				entry.startsWith(".import-"),
			),
		).toEqual([]);
	});

	it.each([
		"staging",
		"publication",
	] as const)(
		"joins the %s native copy callback before cancellation cleanup settles",
		async (phase) => {
			const packageId = "package:cancelled-import";
			const roots = readRoots(root);
			const original = createTestSerapack(undefined, packageId, "1.0");
			const replacement = createTestSerapack(undefined, packageId, "1.1");
			const filename = "installed.serapack";
			const target = await writePackage({
				root: roots.user,
				packageId,
				filename,
				bytes: original,
			});
			const source = join(root, "replacement.serapack");
			await writeFile(source, replacement);
			const native = await createNodeFileSystem();
			const releaseCopy = createPromiseGate();
			const callbackFinished = createPromiseGate();
			const events: string[] = [];
			let heldDestination: string | undefined;
			const fileSystem = {
				...native,
				copyFile: (from, to) => {
					const hold = phase === "staging" ? from === source : dirname(to) === roots.user;
					if (!hold) return native.copyFile(from, to);
					// A native callback continues after Effect interruption unless its caller joins it.
					return Effect.promise(async () => {
						try {
							await writeFile(to, replacement.slice(0, 16));
							heldDestination = to;
							await releaseCopy.promise;
							await copyFile(from, to);
							events.push("copy complete");
						} finally {
							callbackFinished.resolve();
						}
					});
				},
				remove: (path, options) =>
					Effect.gen(function* () {
						if (basename(path).startsWith(".import-")) {
							events.push(
								dirname(path) === roots.user
									? "pending cleanup"
									: "staging cleanup",
							);
						}
						yield* native.remove(path, options);
					}),
			} satisfies FileSystem.FileSystem;
			const catalog = await createCatalog(root, fileSystem);
			await Effect.runPromise(catalog.listFx);
			const importing = Effect.runFork(catalog.importFx(source));
			await vi.waitFor(() => expect(heldDestination).toBeDefined());
			let settled = false;
			const interrupted = Effect.runPromise(Fiber.interrupt(importing)).then(() => {
				settled = true;
				events.push("interruption settled");
			});
			try {
				await new Promise<void>((complete) => setImmediate(complete));
				expect(settled).toBe(false);
				expect(events).toEqual([]);
				if (heldDestination === undefined) throw new Error("Native copy did not start.");
				expect(new Uint8Array(await readFile(heldDestination))).toEqual(
					replacement.slice(0, 16),
				);
			} finally {
				releaseCopy.resolve();
				await callbackFinished.promise;
				await interrupted;
			}
			expect(events).toEqual([
				"copy complete",
				...(phase === "publication"
					? [
							"pending cleanup",
						]
					: []),
				"staging cleanup",
				"interruption settled",
			]);
			expect(new Uint8Array(await readFile(target))).toEqual(
				phase === "staging" ? original : replacement,
			);
			expect(await readdir(roots.user)).toEqual([
				filename,
			]);
			expect(
				(await readdir(join(root, "installed"))).filter((entry) =>
					entry.startsWith(".import-"),
				),
			).toEqual([]);
		},
	);
});
