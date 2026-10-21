import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { access, mkdtemp, realpath, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createFilesystemGameDirectoryCatalogFx } from "~/game-catalog/fx/createFilesystemGameDirectoryCatalogFx";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

let root = "";
const run = Effect.runPromise;
const writeGame = (path: string, id: string, version = "1.0") =>
	Effect.runPromise(
		writeTestGameDirectoryFx(path, testGameDirectoryConfig, id, version).pipe(
			Effect.provide(NodeServices.layer),
		),
	);
const createCatalog = (mode: "game" | "mini" = "game") =>
	Effect.runPromise(
		createFilesystemGameDirectoryCatalogFx({
			mode,
			bundledRoot: join(root, "bundled"),
			apiBaseUrl: "http://127.0.0.1:1234/api",
			userRoot: join(root, "catalog"),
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

it("plays bundled directories in place and resolves the exact external override", async () => {
	await writeGame(join(root, "bundled", "default"), "main");
	const main = await writeGame(join(root, "external-main"), "main", "1.1");
	const catalog = await createCatalog();
	await run(catalog.importFx(main));
	const loaded = await run(catalog.readFx("main", "renderer"));
	expect(loaded).toHaveLength(2);
	const session = loaded[1]?.resourceSessionId;
	if (session === undefined) throw new Error("Missing resource session");
	expect(catalog.readResourceFn(session, "asset-water")?.root).toBe(main);
	await expect(access(join(root, "installed"))).rejects.toThrow();
});

it("Mini admits only its bundled default and preserves external registrations without reading them", async () => {
	await writeGame(join(root, "bundled", "default"), "arbitrary-default");
	await writeGame(join(root, "bundled", "additional", "extra"), "extra");
	const override = await writeGame(join(root, "override"), "arbitrary-default", "1.1");
	const external = await writeGame(join(root, "external"), "external");
	const full = await createCatalog();
	await run(full.importFx(override));
	await run(full.importFx(external));
	const registrations = join(root, "catalog", "directories.json");
	const mini = await createCatalog("mini");
	expect(await run(mini.listFx)).toEqual([
		expect.objectContaining({
			packageId: "arbitrary-default",
			source: "bundled",
			isDefault: true,
		}),
	]);
	const [loaded] = await run(mini.readFx("arbitrary-default"));
	expect(loaded?.version).toBe("1.0");
	expect(await run(mini.readFx("external"))).toEqual([]);
	expect(await run(mini.readFx("extra"))).toEqual([]);
	await writeFile(registrations, "invalid old catalog");
	expect(await run(mini.listFx)).toHaveLength(1);
	await expect(run(mini.importFx(external))).rejects.toThrow("only plays its bundled game");
	await expect(run(mini.removeFx("external"))).rejects.toThrow("only plays its bundled game");
	expect(await readFile(registrations, "utf8")).toBe("invalid old catalog");
	await rm(join(root, "bundled", "default"), {
		recursive: true,
	});
	expect(await run(mini.listFx)).toEqual([]);
	expect(await run(mini.readFx("arbitrary-default"))).toEqual([]);
});

it("unregisters an external game without deleting its project or retiring open resource URLs", async () => {
	const source = await writeGame(join(root, "source"), "external");
	const catalog = await createCatalog();
	await run(catalog.importFx(source));
	const [game] = await run(catalog.readFx("external", "owner"));
	if (game?.resourceSessionId === undefined) throw new Error("Missing resource session");
	await run(catalog.removeFx("external"));
	expect(await run(catalog.listFx)).toEqual([]);
	expect(await readFile(join(source, "pack.json"), "utf8")).toContain("external");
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
	await writeFile(join(invalid, "pack.json"), "broken");
	await expect(run(catalog.importFx(invalid))).rejects.toThrow();
	expect(await readFile(join(root, "catalog", "directories.json"), "utf8")).toBe(before);
	expect(await run(catalog.listFx)).toEqual([
		expect.objectContaining({
			packageId: "kept",
		}),
	]);
});
