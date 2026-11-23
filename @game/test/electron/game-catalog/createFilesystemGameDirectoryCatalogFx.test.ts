// long-file: 246 lines; five filesystem catalog scenarios on one owner that share one temporary root, game writer and catalog factory.
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Cause, Effect, Exit, FileSystem, PlatformError } from "effect";
import { access, mkdtemp, realpath, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFilesystemGameDirectoryCatalogFx } from "~/game-catalog/fx/createFilesystemGameDirectoryCatalogFx";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import {
	GameDirectoryTestUids as U,
	testGameDirectoryConfig,
	testGameDirectoryResources,
} from "~test/game-directory-support/fx/testGameDirectoryConfig";

const iconRead = vi.hoisted<{
	cause?: Cause.Cause<unknown>;
}>(() => ({}));
vi.mock("~/game-config-resource/fx/readVisualIconFx", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/game-config-resource/fx/readVisualIconFx")>();
	return {
		readVisualIconFx: (source: string) =>
			iconRead.cause === undefined
				? original.readVisualIconFx(source)
				: Effect.failCause(iconRead.cause),
	};
});

let root = "";
const run = Effect.runPromise;
const writeGame = (path: string, id: string, version = "1.0", config = testGameDirectoryConfig) =>
	Effect.runPromise(
		writeTestGameDirectoryFx(path, config, testGameDirectoryResources, id, version).pipe(
			Effect.provide(TestNodeServicesLayer),
		),
	);
const createCatalog = (mode: "game" | "mini" = "game", fileSystem?: FileSystem.FileSystem) =>
	Effect.runPromise(
		createFilesystemGameDirectoryCatalogFx({
			mode,
			bundledRoot: join(root, "bundled"),
			apiBaseUrl: "http://127.0.0.1:1234/api",
			userRoot: join(root, "catalog"),
		}).pipe(
			(effect) =>
				fileSystem === undefined
					? effect
					: Effect.provideService(effect, FileSystem.FileSystem, fileSystem),
			Effect.provide(TestNodeServicesLayer),
		),
	);
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-game-directory-catalog-")));
});
afterEach(async () => {
	iconRead.cause = undefined;
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("plays bundled directories in place and resolves the exact external override", async () => {
	await writeGame(join(root, "bundled", "default"), "main");
	const main = await writeGame(join(root, "external-main"), "main", "1.1", {
		...testGameDirectoryConfig,
		translations: {
			cs: [
				{
					target: {
						type: "game",
						field: "title",
					},
					value: "Test game",
					translation: "Zkušební hra",
				},
			],
		},
		resources: {
			...testGameDirectoryConfig.resources,
			icon: U.waterArtwork,
		},
	});
	const catalog = await createCatalog();
	await run(catalog.importFx(main));
	const loaded = await run(catalog.readFx("main", "renderer"));
	expect(loaded).toEqual(
		expect.objectContaining({
			title: "Test game",
			titleTranslations: {
				cs: "Zkušební hra",
			},
			source: "user",
		}),
	);
	expect(loaded).not.toHaveProperty("isDefault");
	expect(loaded?.config.meta.title).toBe("Test game");
	const session = loaded?.resourceSessionId;
	if (session === undefined) throw new Error("Missing resource session");
	expect(catalog.readResourceFn(session, U.waterArtwork)?.root).toBe(main);
	await expect(access(join(root, "installed"))).rejects.toThrow();
	// The user copy replaces its bundled directory in the listing.
	expect(await run(catalog.listFx)).toEqual([
		expect.objectContaining({
			packageId: "main",
			source: "user",
			isDefault: true,
			overridesBundled: true,
		}),
	]);
	expect((await run(catalog.listFx)).find(({ source }) => source === "user")?.iconUrl).toBe(
		`data:image/avif;base64,${(await readFile(join(main, `${U.waterArtwork}.avif`))).toString("base64")}`,
	);
	const failure = new Error("Invalid icon");
	const defect = new Error("Icon read cleanup failed");
	let cause = Cause.fail(failure);
	iconRead.cause = cause;
	const listFx = catalog.listFx;
	expect((await run(listFx)).find(({ source }) => source === "user")?.iconUrl).toBeUndefined();
	cause = Cause.combine(Cause.combine(cause, Cause.die(defect)), Cause.interrupt(472));
	iconRead.cause = cause;
	const exit = await Effect.runPromiseExit(listFx);
	if (Exit.isSuccess(exit)) throw new Error("Fatal icon failure was hidden");
	expect(exit.cause.reasons).toMatchObject(
		cause.reasons.map(({ annotations: _, ...reason }) => reason),
	);
	expect(exit.cause.reasons.find(Cause.isFailReason)?.error).toBe(failure);
	expect(exit.cause.reasons.find(Cause.isDieReason)?.defect).toBe(defect);

	await writeFile(join(main, "pack.json"), "invalid pack");
	const fallback = await run(catalog.readFx("main", "renderer"));
	expect(fallback).toEqual(
		expect.objectContaining({
			source: "bundled",
		}),
	);
});

it("Mini admits only its bundled default and preserves external registrations without reading them", async () => {
	await writeGame(join(root, "bundled", "default"), "arbitrary-default");
	await writeGame(join(root, "bundled", "pack", "extra"), "extra");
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
	const loaded = await run(mini.readFx("arbitrary-default", "mini-renderer"));
	expect(loaded?.version).toBe("1.0");
	expect(await run(mini.readFx("external", "mini-renderer"))).toBeNull();
	expect(await run(mini.readFx("extra", "mini-renderer"))).toBeNull();
	await writeFile(registrations, "invalid old catalog");
	expect(await run(mini.listFx)).toHaveLength(1);
	await expect(run(mini.importFx(external))).rejects.toThrow("only plays its bundled game");
	await expect(run(mini.removeFx("external"))).rejects.toThrow("only plays its bundled game");
	expect(await readFile(registrations, "utf8")).toBe("invalid old catalog");
	await rm(join(root, "bundled", "default"), {
		recursive: true,
	});
	expect(await run(mini.listFx)).toEqual([]);
	expect(await run(mini.readFx("arbitrary-default", "mini-renderer"))).toBeNull();
});

it("rejects duplicate admitted identities outside the requested package", async () => {
	await writeGame(join(root, "bundled", "default"), "main");
	await writeGame(join(root, "bundled", "pack", "first"), "duplicate");
	await writeGame(join(root, "bundled", "pack", "second"), "duplicate");
	const catalog = await createCatalog();

	await expect(run(catalog.readFx("main", "renderer"))).rejects.toThrow(
		"Multiple bundled directories declare game duplicate.",
	);
});

it("unregisters an external game without deleting its project or retiring open resource URLs", async () => {
	const source = await writeGame(join(root, "source"), "external");
	const catalog = await createCatalog();
	await run(catalog.importFx(source));
	const game = await run(catalog.readFx("external", "owner"));
	if (game?.resourceSessionId === undefined) throw new Error("Missing resource session");
	await run(catalog.removeFx("external"));
	expect(await run(catalog.listFx)).toEqual([]);
	expect(await readFile(join(source, "pack.json"), "utf8")).toContain("external");
	expect(catalog.readResourceFn(game.resourceSessionId, U.waterArtwork)).toBeDefined();
	await run(
		catalog.releaseResourcesFx("other", [
			game.resourceSessionId,
		]),
	);
	expect(catalog.readResourceFn(game.resourceSessionId, U.waterArtwork)).toBeDefined();
	await run(catalog.releaseConsumerFx("owner"));
	expect(catalog.readResourceFn(game.resourceSessionId, U.waterArtwork)).toBeUndefined();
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
	const native = await run(FileSystem.FileSystem.pipe(Effect.provide(TestNodeServicesLayer)));
	const failure = PlatformError.systemError({
		_tag: "PermissionDenied",
		module: "FileSystem",
		method: "readFile",
	});
	const defect = new Error("Directory read cleanup failed");
	let cause = Cause.fail(failure),
		rejectRead = true;
	const faulted = await createCatalog("game", {
		...native,
		readFile: (path) =>
			rejectRead && String(path) === join(source, "pack.json")
				? Effect.failCause(cause)
				: native.readFile(path),
	});
	expect(await run(faulted.listFx)).toEqual([]);
	cause = Cause.combine(Cause.combine(cause, Cause.die(defect)), Cause.interrupt(473));
	const exit = await Effect.runPromiseExit(faulted.listFx);
	if (Exit.isSuccess(exit)) throw new Error("Fatal directory failure was hidden");
	expect(exit.cause.reasons).toMatchObject(
		cause.reasons.map(({ annotations: _, ...reason }) => reason),
	);
	expect(exit.cause.reasons.find(Cause.isFailReason)?.error).toBe(failure);
	expect(exit.cause.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
	expect(await readFile(join(root, "catalog", "directories.json"), "utf8")).toBe(before);
	rejectRead = false;
	expect(await run(faulted.listFx)).toHaveLength(1);
});
