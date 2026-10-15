import type { GameDirectoryStorage as GameDirectoryStorageService } from "~/game-catalog/service/GameDirectoryStorage";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { Hono } from "hono";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { SaveApi, type SaveApiEnvironment } from "~/game-persistence/http/SaveApi";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";
import { createFilesystemGameSaveFilesFx } from "~/game-persistence/fx/createFilesystemGameSaveFilesFx";

let root = "";
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-save-http-"));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("round-trips opaque save bytes and exact game identities without conflating missing and empty slots", async () => {
	const saves = await Effect.runPromise(
		createFilesystemGameSaveFilesFx({
			root,
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	const app = new Hono<SaveApiEnvironment>()
		.use("*", async (context, next) => {
			context.set("runPromiseFn", Effect.runPromise);
			context.set("saves", saves);
			await next();
		})
		.route("/api", SaveApi);
	const storage = await Effect.runPromise(
		createHttpGameSaveStorageFx({
			baseUrl: "http://localhost/api",
			clientId: "client",
			readyFx: Effect.void,
			subscribeSessionReplacedFn: () => () => {},
			fetchFn: (input, init) => Promise.resolve(app.fetch(new Request(input, init))),
		}),
	);
	const key = {
		packageId: "game:\udc00",
	};
	const replacementKey = {
		packageId: "game:\ufffd",
	};
	expect(await Effect.runPromise(storage.readFx(key))).toBeNull();
	const bytes = new Uint8Array([
		0,
		255,
		10,
		13,
		128,
	]);
	await Effect.runPromise(storage.writeFx(key, bytes, "manual"));
	expect(await Effect.runPromise(storage.readFx(key, "manual"))).toEqual(bytes);
	expect(await Effect.runPromise(storage.readFx(replacementKey, "manual"))).toBeNull();
	expect(
		(await Effect.runPromise(storage.listFx(key))).find(({ slot }) => slot === "manual")
			?.savedAt,
	).toBeTypeOf("number");
	await Effect.runPromise(storage.restoreFx(key, new Uint8Array()));
	expect(await Effect.runPromise(storage.readFx(key))).toEqual(new Uint8Array());
	await Effect.runPromise(storage.clearFx(key));
	expect(await Effect.runPromise(storage.readFx(key, "manual"))).toBeNull();
});

it("uses the same browser HTTP save client for game bootstrap, manual save and validated restore on an independent API origin", async () => {
	const { createGameFx } = await import("~/installed-game/fx/createGameFx");
	const { GameDirectoryStorage } = await import("~/game-catalog/service/GameDirectoryStorage");
	const { GameSaveStorage } = await import("~/game-persistence/service/GameSaveStorage");
	const { GameIncidentStorage } = await import("~/installed-game/service/GameIncidentStorage");
	const { ApplicationDiagnostics } = await import(
		"~/application-diagnostics/service/ApplicationDiagnostics"
	);
	const { testGameDirectoryConfig } = await import(
		"~test/game-directory-support/fx/testGameDirectoryConfig"
	);
	const { SerakkiAppVersion } = await import("~shared/SerakkiAppMetadata");
	const { spawnItemFx } = await import("~test/support/spawnItemFx");
	const saves = await Effect.runPromise(
		createFilesystemGameSaveFilesFx({
			root,
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	const app = new Hono<SaveApiEnvironment>()
		.use("*", async (context, next) => {
			context.set("saves", saves);
			context.set("runPromiseFn", Effect.runPromise);
			await next();
		})
		.route("/api", SaveApi);
	const storage = await Effect.runPromise(
		createHttpGameSaveStorageFx({
			baseUrl: "https://data.serakki.test/api",
			clientId: "browser-client",
			readyFx: Effect.void,
			subscribeSessionReplacedFn: () => () => {},
			fetchFn: (input, init) => Promise.resolve(app.fetch(new Request(input, init))),
		}),
	);
	const file: GameDirectoryStorageService.InstalledFile = {
		packageId: testGameDirectoryConfig.meta.id,
		filename: "game",
		contentHash: "a".repeat(64),
		title: "Test game",
		runtime: "mini",
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		source: "user",
		overridesBundled: false,
		config: testGameDirectoryConfig,
		resources: [
			{
				uid: "hero",
				type: "image",
				url: "https://media.serakki.test/hero.avif",
			},
			{
				uid: "asset-water",
				type: "artwork",
				url: "https://media.serakki.test/water.avif",
			},
		],
	};
	const loadFn = () =>
		Effect.runPromise(
			createGameFx({
				packageId: file.packageId,
				runRendererEffectFn: Effect.runSync,
			}).pipe(
				Effect.provideService(GameDirectoryStorage, {
					listFx: Effect.succeed([
						file,
					]),
					readFx: () =>
						Effect.succeed([
							file,
						]),
					removeFx: () => Effect.void,
				}),
				Effect.provideService(GameSaveStorage, storage),
				Effect.provideService(GameIncidentStorage, {
					writeFx: () => Effect.void,
				}),
				Effect.provideService(ApplicationDiagnostics, {
					writeApplicationLogFx: () => Effect.void,
					writeDiagnosticRecordFx: () => Effect.void,
				}),
			),
		);
	const game = await loadFn();
	try {
		await game.runFn(
			spawnItemFx({
				id: "saved-water",
				itemUid: "water",
				location: {
					scope: "board",
					space: 0,
					position: {
						x: 0,
						y: 0,
					},
				},
			}),
		);
		await Effect.runPromise(game.manualSaveFx);
		await game.runFn(
			spawnItemFx({
				id: "later-water",
				itemUid: "water",
				location: {
					scope: "board",
					space: 0,
					position: {
						x: 0,
						y: 1,
					},
				},
			}),
		);
		expect(game.getSnapshotFn().items).toHaveLength(3);
		const restore = await Effect.runPromise(game.prepareRestoreFx("manual"));
		await Effect.runPromise(game.disposeWithoutSaveFx);
		await Effect.runPromise(restore);
		const loaded = await loadFn();
		try {
			expect(loaded.getSnapshotFn().items).toHaveLength(2);
			expect(loaded.getSnapshotFn().items.some(({ id }) => id === "saved-water")).toBe(true);
			expect(loaded.getSnapshotFn().items.some(({ id }) => id === "later-water")).toBe(false);
		} finally {
			await Effect.runPromise(loaded.disposeWithoutSaveFx);
		}
	} finally {
		await Effect.runPromise(game.disposeWithoutSaveFx);
	}
});
