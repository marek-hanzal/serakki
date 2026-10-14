import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { access, mkdir, mkdtemp, realpath, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createFilesystemGameDirectoryCatalogFx } from "~/game-catalog/filesystem/fx/createFilesystemGameDirectoryCatalogFx";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { readDefaultPackageIdFx } from "~/game-catalog/fx/readDefaultPackageIdFx";

let root = "";
const run = Effect.runPromise;
const writeGame = (path: string, id: string, version = "1.0") =>
	Effect.runPromise(
		writeTestGameDirectoryFx(path, testGameDirectoryConfig, id, version).pipe(
			Effect.provide(NodeServices.layer),
		),
	);
const createCatalog = () =>
	Effect.runPromise(
		createFilesystemGameDirectoryCatalogFx({
			bundledRoot: join(root, "bundled"),
			apiBaseUrl: "http://127.0.0.1:1234/api",
			userRoot: join(root, "catalog"),
			runtime: "game",
		}).pipe(Effect.provide(NodeServices.layer)),
	);
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-game-directory-catalog-")));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("plays bundled directories in place and preserves default identity through external overrides", async () => {
	await writeGame(join(root, "bundled", "default"), "main");
	await writeGame(join(root, "bundled", "additional", "mini"), "companion");
	const main = await writeGame(join(root, "external-main"), "main", "1.1");
	const companion = await writeGame(join(root, "external-mini"), "companion", "1.1");
	const catalog = await createCatalog();
	expect(await run(catalog.importFx(main))).toMatchObject({
		packageId: "main",
		isDefault: true,
		overridesBundled: true,
	});
	expect(await run(catalog.importFx(companion))).toMatchObject({
		isDefault: false,
		overridesBundled: true,
	});
	const files = await run(catalog.listFx);
	expect(
		await run(
			readDefaultPackageIdFx({
				candidates: files,
			}),
		),
	).toBe("main");
	expect(files.filter((file) => file.isDefault).map((file) => file.packageId)).toEqual([
		"main",
		"main",
	]);
	const loaded = await run(catalog.readFx("main", "renderer"));
	expect(loaded).toHaveLength(2);
	const session = loaded[1]?.resourceSessionId;
	if (session === undefined) throw new Error("Missing resource session");
	expect(catalog.readResourceFn(session, "asset-water")?.root).toBe(main);
	await expect(access(join(root, "installed"))).rejects.toThrow();
});

it("unregisters an external game without deleting its project or retiring open resource URLs", async () => {
	const source = await writeGame(join(root, "source"), "external");
	await mkdir(join(source, "notes"));
	await writeFile(join(source, "notes", "author.json"), "ignored editor extension");
	const catalog = await createCatalog();
	await run(catalog.importFx(source));
	const [game] = await run(catalog.readFx("external", "owner"));
	if (game?.resourceSessionId === undefined) throw new Error("Missing resource session");
	await run(catalog.removeFx("external"));
	expect(await run(catalog.listFx)).toEqual([]);
	expect(await readFile(join(source, "game.json"), "utf8")).toContain("external");
	expect(catalog.readResourceFn(game.resourceSessionId, "asset-water")).toBeDefined();
	await run(
		catalog.releaseResourcesFx("other", [
			game.resourceSessionId,
		]),
	);
	expect(catalog.readResourceFn(game.resourceSessionId, "asset-water")).toBeDefined();
	await run(catalog.releaseConsumerFx("owner"));
	expect(catalog.readResourceFn(game.resourceSessionId, "asset-water")).toBeUndefined();
});

it("failed directory admission leaves the registered game unchanged", async () => {
	const source = await writeGame(join(root, "source"), "kept");
	const invalid = await writeGame(join(root, "invalid"), "invalid");
	const catalog = await createCatalog();
	await run(catalog.importFx(source));
	const before = await readFile(join(root, "catalog", "directories.json"), "utf8");
	await writeFile(join(invalid, "items", "water.json"), "broken");
	await expect(run(catalog.importFx(invalid))).rejects.toThrow();
	expect(await readFile(join(root, "catalog", "directories.json"), "utf8")).toBe(before);
	expect(await run(catalog.listFx)).toEqual([
		expect.objectContaining({
			packageId: "kept",
		}),
	]);
});

it("rejects Game content in Mini before changing the path catalog", async () => {
	const source = join(root, "full");
	await Effect.runPromise(
		writeTestGameDirectoryFx(source, {
			...testGameDirectoryConfig,
			meta: {
				...testGameDirectoryConfig.meta,
				runtime: "game",
			},
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	const catalog = await Effect.runPromise(
		createFilesystemGameDirectoryCatalogFx({
			bundledRoot: join(root, "bundled"),
			apiBaseUrl: "http://127.0.0.1:1234/api",
			userRoot: join(root, "catalog"),
			runtime: "mini",
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	await expect(run(catalog.importFx(source))).rejects.toThrow("cannot run in Mini");
	await expect(access(join(root, "catalog", "directories.json"))).rejects.toThrow();
});

it("keeps malformed path-catalog JSON recoverable after repair", async () => {
	const catalog = await createCatalog();
	await mkdir(join(root, "catalog"), {
		recursive: true,
	});
	await writeFile(join(root, "catalog", "directories.json"), "broken");
	expect((await run(Effect.result(catalog.listFx)))._tag).toBe("Failure");
	await writeFile(join(root, "catalog", "directories.json"), "[]");
	expect(await run(catalog.listFx)).toEqual([]);
});
