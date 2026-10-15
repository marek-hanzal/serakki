import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Cause, Deferred, Effect, Exit, Fiber, Option } from "effect";
import { TestClock } from "effect/testing";
import { it } from "@effect/vitest";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";

import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createGameFx as createGameFromPackageFx } from "~/installed-game/fx/createGameFx";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { installTestPngDecoder } from "~test/game-directory-support/fn/createTestPngBytes";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import {
	createJobTestConfig,
	jobTestResources,
	prepareJobLineFx,
} from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";

const encodeJsonFn = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

const createGameFx = ({
	directoryStorage,
	saveStorage,
	...props
}: Omit<createGameFromPackageFx.Props, "runRendererEffectFn"> & {
	readonly directoryStorage: GameDirectoryStorage;
	readonly saveStorage: GameSaveStorage;
}) =>
	createGameFromPackageFx({
		...props,
		runRendererEffectFn: Effect.runSync,
	})
		.pipe(
			Effect.provideService(
				ApplicationDiagnostics,
				Effect.runSync(
					createTestApplicationDiagnosticsFx(() =>
						typeof window === "undefined"
							? undefined
							: readTestRendererApiFn()?.diagnostics,
					),
				),
			),
			Effect.provideService(
				GameIncidentStorage,
				Effect.runSync(
					createTestGameIncidentStorageFx(() =>
						typeof window === "undefined"
							? undefined
							: readTestRendererApiFn()?.incident,
					),
				),
			),
		)
		.pipe(
			Effect.provideService(GameDirectoryStorage, directoryStorage),
			Effect.provideService(GameSaveStorage, saveStorage),
		);

const createStorages = async (version = "1.0", introduction?: string) => {
	const releaseResourcesFx = vi.fn(() => Effect.void);
	const file: GameDirectoryStorage.InstalledFile = {
		resourceSessionId: "installation:test",
		packageId: testGameDirectoryConfig.meta.id,
		filename: "test-game",
		contentHash: "a".repeat(64),
		title: testGameDirectoryConfig.meta.title,
		runtime: "mini" as const,
		version,
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		config: {
			...testGameDirectoryConfig,
			meta: {
				...testGameDirectoryConfig.meta,
				introduction,
			},
		},
		resources: [
			{
				uid: "hero",
				type: "image",
				url: "serakki://test/hero",
			},
			{
				uid: "artwork:water",
				type: "artwork",
				url: "serakki://test/asset-water",
			},
		],
		source: "user",
		overridesBundled: false,
	};
	const directoryStorage: GameDirectoryStorage = {
		releaseResourcesFx,
		listFx: Effect.succeed([
			file,
		]),
		readFx: (packageId) =>
			Effect.succeed(
				packageId === file.packageId
					? [
							file,
						]
					: [],
			),
		removeFx: () => Effect.void,
	};
	let saved: Uint8Array | null = null;
	let clears = 0;
	const saveStorage: GameSaveStorage = {
		listFx: () => Effect.succeed([]),
		restoreFx: (_key, bytes) =>
			Effect.sync(() => {
				saved = bytes.slice();
			}),
		readFx: () => Effect.sync(() => saved?.slice() ?? null),
		clearFx: () =>
			Effect.sync(() => {
				clears += 1;
				saved = null;
			}),
		writeFx: (_key, bytes) =>
			Effect.sync(() => {
				saved = bytes.slice();
			}),
	};
	return {
		directoryStorage,
		releaseResourcesFx,
		descriptor: file,
		packageId: file.packageId,
		saveKey: {
			packageId: file.packageId,
		} satisfies GameSaveStorage.Key,
		readSaved: () => saved,
		readClearCount: () => clears,
		setSaved: (bytes: Uint8Array | null) => {
			saved = bytes?.slice() ?? null;
		},
		saveStorage,
	};
};

describe("createGameFx", () => {
	it.effect("keeps new and restored sessions paused until gameplay explicitly resumes", () =>
		Effect.gen(function* () {
			const storages = yield* Effect.promise(() => createStorages());
			const config = createJobTestConfig();
			const loadFx = createGameFx({
				packageId: config.meta.id,
				directoryStorage: {
					...storages.directoryStorage,
					readFx: () =>
						Effect.succeed([
							{
								...storages.descriptor,
								packageId: config.meta.id,
								config,
								resources: jobTestResources.map(({ uid, type }) => ({
									uid,
									type,
									url: `serakki://test/${uid}`,
								})),
							},
						]),
				},
				saveStorage: storages.saveStorage,
			});
			const game = yield* loadFx;
			yield* Effect.gen(function* () {
				yield* game.runFx(
					Effect.gen(function* () {
						yield* prepareJobLineFx();
						yield* startLineFx({
							ownerItemId: "runtime:forge",
							lineUid: "line:forge:run",
						});
					}),
				);
				yield* TestClock.adjust(3_600_000);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(1000);
				yield* game.runFx(GameLoopFx.pipe(Effect.flatMap((loop) => loop.resume)));
				yield* TestClock.adjust(100);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(900);
			}).pipe(Effect.ensuring(game.disposeFx.pipe(Effect.orDie)));

			const restored = yield* loadFx;
			yield* Effect.gen(function* () {
				yield* TestClock.adjust(3_600_000);
				expect(restored.getSnapshotFn().jobs[0]?.remainingMs).toBe(900);
				yield* restored.runFx(GameLoopFx.pipe(Effect.flatMap((loop) => loop.resume)));
				yield* TestClock.adjust(100);
				expect(restored.getSnapshotFn().jobs[0]?.remainingMs).toBe(800);
			}).pipe(Effect.ensuring(restored.disposeWithoutSaveFx.pipe(Effect.orDie)));
		}),
	);

	it("pins validated restore bytes and rejects missing, incompatible or invalid snapshots", async () => {
		const storages = await createStorages();
		const game = await Effect.runPromise(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		try {
			await Effect.runPromise(game.flushSaveFx);
			const bytes = storages.readSaved();
			if (bytes === null) throw new Error("Expected saved bytes");
			const saved = await Effect.runPromise(decodeSerakkiSaveFx(bytes));
			const apply = await Effect.runPromise(game.prepareRestoreFx("manual"));
			storages.setSaved(
				encodeJsonFn({
					invalid: true,
				}),
			);
			await Effect.runPromise(apply);
			expect(storages.readSaved()).toEqual(bytes);
			for (const rejected of [
				null,
				encodeJsonFn({
					invalid: true,
				}),
				encodeJsonFn({
					...saved,
					version: "2.0",
				}),
				encodeJsonFn({
					...saved,
					state: {
						...saved.state,
						items: saved.state.items.map((item) => ({
							...item,
							itemId: "missing",
						})),
					},
				}),
			]) {
				storages.setSaved(rejected);
				await expect(Effect.runPromise(game.prepareRestoreFx("manual"))).rejects.toThrow();
				expect(storages.readSaved()).toEqual(rejected);
				expect(game.getFatalErrorFn()).toBeNull();
			}
		} finally {
			await Effect.runPromise(game.disposeWithoutSaveFx);
		}
	});

	beforeEach(() => {
		installTestPngDecoder();
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it("starts one selected package, persists its state and restores it without a second start", async () => {
		const storages = await createStorages();
		const first = await Effect.runPromise(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);

		expect(first.directory.packageId).toBe(storages.packageId);
		expect(serializeGameConfigFn(first.config)).toEqual(testGameDirectoryConfig);
		expect(first.getSnapshotFn().items).toEqual([
			expect.objectContaining({
				item: testGameDirectoryConfig.items.water,
				location: {
					scope: "board",
					space: 0,
					position: {
						x: 1,
						y: 0,
					},
				},
			}),
		]);
		expect(first.getResourceUrlFn("artwork:water")).toBe("serakki://test/asset-water");
		await Effect.runPromise(first.disposeFx);
		expect(storages.readSaved()).not.toBeNull();

		const restored = await Effect.runPromise(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		try {
			expect(restored.getSnapshotFn().items).toHaveLength(1);
			expect(restored.getSnapshotFn().items[0]?.item.uid).toBe("water");
		} finally {
			await Effect.runPromise(restored.disposeFx);
		}
	});

	it("keeps a welcome unsaved until Continue, starts once and skips it when restoring", async () => {
		const content = "# Welcome\n\nBuild **something**.\n\n- Have fun";
		const storages = await createStorages("1.0", content);
		const loadFn = () =>
			Effect.runPromise(
				createGameFx({
					packageId: storages.packageId,
					directoryStorage: storages.directoryStorage,
					saveStorage: storages.saveStorage,
				}),
			);
		const abandoned = await loadFn();
		expect(abandoned.introduction?.readFn()).toBe(content);
		expect(abandoned.getSnapshotFn().items).toEqual([]);
		await Effect.runPromise(abandoned.flushSaveFx);
		expect(storages.readSaved()).toBeNull();
		await Effect.runPromise(abandoned.disposeFx);
		expect(storages.readSaved()).toBeNull();

		const game = await loadFn();
		try {
			expect(game.introduction?.readFn()).toBe(content);
			const introduction = game.introduction!;
			await Promise.all([
				Effect.runPromise(introduction.continueFx),
				Effect.runPromise(introduction.continueFx),
			]);
			expect(introduction.readFn()).toBeUndefined();
			expect(game.getSnapshotFn().items).toHaveLength(1);
			expect(storages.readSaved()).not.toBeNull();
		} finally {
			await Effect.runPromise(game.disposeFx);
		}
		const restored = await loadFn();
		try {
			expect(restored.introduction).toBeUndefined();
			expect(restored.getSnapshotFn().items).toHaveLength(1);
		} finally {
			await Effect.runPromise(restored.disposeFx);
		}
	});

	it("starts immediately when the authored introduction contains only whitespace", async () => {
		const storages = await createStorages("1.0", " \n\t");
		const game = await Effect.runPromise(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		try {
			expect(game.introduction).toBeUndefined();
			expect(game.getSnapshotFn().items).toHaveLength(1);
		} finally {
			await Effect.runPromise(game.disposeFx);
		}
		expect(storages.readSaved()).not.toBeNull();
	});

	it("restores an older compatible minor save and stamps the current directory version", async () => {
		const storages = await createStorages("1.1");
		const first = await Effect.runPromise(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		await Effect.runPromise(first.disposeFx);
		const bytes = storages.readSaved();
		if (bytes === null) throw new Error("Expected a save.");
		const saved = await Effect.runPromise(decodeSerakkiSaveFx(bytes));
		storages.setSaved(
			encodeJsonFn({
				...saved,
				version: "1.0",
			}),
		);

		const restored = await Effect.runPromise(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		await Effect.runPromise(restored.disposeFx);
		const upgradedBytes = storages.readSaved();
		if (upgradedBytes === null) throw new Error("Expected an upgraded save.");
		expect((await Effect.runPromise(decodeSerakkiSaveFx(upgradedBytes))).version).toBe("1.1");
	});

	it("rejects a different gameplay major without changing its save", async () => {
		const storages = await createStorages();
		const first = await Effect.runPromise(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		await first.runFn(
			spawnItemFx({
				id: "runtime:old-major",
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
		await Effect.runPromise(first.disposeFx);
		const bytes = storages.readSaved();
		if (bytes === null) throw new Error("Expected a save.");
		const saved = await Effect.runPromise(decodeSerakkiSaveFx(bytes));
		const incompatibleBytes = encodeJsonFn({
			...saved,
			version: "2.0",
		});
		storages.setSaved(incompatibleBytes);

		await expect(
			Effect.runPromise(
				createGameFx({
					packageId: storages.packageId,
					directoryStorage: storages.directoryStorage,
					saveStorage: storages.saveStorage,
				}),
			),
		).rejects.toBeInstanceOf(GameSaveBootstrapError);
		expect(storages.readClearCount()).toBe(0);
		expect(storages.readSaved()).toEqual(incompatibleBytes);
	});

	it("retries failed public game disposal without releasing its retry resources", async () => {
		const storages = await createStorages();
		const diagnosticWrites: Array<DiagnosticRecordSchema.Type> = [];
		vi.stubGlobal("window", {
			serakki: {
				diagnostics: {
					writeFn: (record: DiagnosticRecordSchema.Type) => {
						diagnosticWrites.push(record);
						return Promise.resolve();
					},
				},
			},
		});
		const failure = new Error("disk full");
		let writes = 0;
		const saveStorage: GameSaveStorage = {
			...storages.saveStorage,
			writeFx: (key, bytes) =>
				Effect.suspend(() => {
					writes += 1;
					if (writes === 1) return Effect.fail(failure);
					return storages.saveStorage.writeFx(key, bytes);
				}),
		};
		const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL");
		const game = await Effect.runPromise(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage,
			}),
		);
		const resourceUrl = game.getResourceUrlFn("artwork:water");
		await game.runFn(
			spawnItemFx({
				id: "runtime:public-disposal-retry",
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

		await expect(Effect.runPromise(game.disposeFx)).rejects.toThrow("disk full");
		expect(writes).toBe(1);
		expect(storages.releaseResourcesFx).not.toHaveBeenCalled();
		expect(diagnosticWrites.some(({ event }) => event === "session-ended")).toBe(false);
		expect(game.getResourceUrlFn("artwork:water")).toBe(resourceUrl);
		expect(revokeObjectUrl).not.toHaveBeenCalled();
		await expect(
			game.runFn(
				spawnItemFx({
					id: "runtime:must-remain-frozen",
					itemUid: "water",
					location: {
						scope: "board",
						space: 0,
						position: {
							x: 1,
							y: 0,
						},
					},
				}),
			),
		).rejects.toThrow("Game session is shutting down.");

		await expect(Effect.runPromise(game.disposeFx)).resolves.toBeUndefined();
		expect(writes).toBe(2);
		expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"installation:test",
		]);
		expect(diagnosticWrites.filter(({ event }) => event === "session-ended")).toEqual([
			expect.objectContaining({
				data: expect.objectContaining({
					reason: "saved",
				}),
			}),
		]);
		expect(revokeObjectUrl).not.toHaveBeenCalled();
		expect(() => game.getResourceUrlFn("artwork:water")).toThrow(
			"Game resource artwork:water is unavailable.",
		);
		const saved = storages.readSaved();
		expect(saved).not.toBeNull();
		if (saved === null) throw new Error("Expected the retried save bytes.");
		const decoded = await Effect.runPromise(decodeSerakkiSaveFx(saved));
		expect(decoded.state.items.map(({ id }) => id)).toContain("runtime:public-disposal-retry");
	});

	it("releases public game resources after explicit discard of a failed save", async () => {
		const storages = await createStorages();
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		vi.stubGlobal("window", {
			serakki: {
				diagnostics: {
					writeFn: () => {
						throw new Error("logger unavailable");
					},
				},
			},
		});
		const saveStorage: GameSaveStorage = {
			...storages.saveStorage,
			writeFx: () => Effect.fail(new Error("disk still full")),
		};
		const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL");
		const game = await Effect.runPromise(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage,
			}),
		);
		await expect(Effect.runPromise(game.disposeFx)).rejects.toThrow("disk still full");
		expect(storages.releaseResourcesFx).not.toHaveBeenCalled();
		expect(revokeObjectUrl).not.toHaveBeenCalled();
		await expect(Effect.runPromise(game.disposeWithoutSaveFx)).resolves.toBeUndefined();
		expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"installation:test",
		]);
		expect(revokeObjectUrl).not.toHaveBeenCalled();
		expect(() => game.getResourceUrlFn("artwork:water")).toThrow(
			"Game resource artwork:water is unavailable.",
		);
	});

	it("rejects an invalid save before constructing or starting a partial game session", async () => {
		const storages = await createStorages();
		storages.setSaved(
			encodeJsonFn({
				version: "not-a-version",
				serakki: SerakkiAppVersion,
				state: {},
			}),
		);
		const createObjectUrl = vi.spyOn(URL, "createObjectURL");

		const exit = await Effect.runPromiseExit(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isSuccess(exit)) throw new Error("Expected invalid save failure.");
		const failure = Cause.findErrorOption(exit.cause);
		expect(Option.isSome(failure)).toBe(true);
		if (Option.isNone(failure)) throw new Error("Expected typed save failure.");
		expect(failure.value).toBeInstanceOf(GameSaveBootstrapError);
		if (!(failure.value instanceof GameSaveBootstrapError))
			throw new Error("Expected GameSaveBootstrapError.");
		expect(failure.value.saveKey).toEqual(storages.saveKey);
		expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"installation:test",
		]);

		expect(createObjectUrl).not.toHaveBeenCalled();
		expect(storages.readSaved()).not.toBeNull();
	});

	it("releases an acquired installation when bootstrap is interrupted before a session exists", async () => {
		const storages = await createStorages();
		let readingSave = false;
		const fiber = Effect.runFork(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: {
					...storages.saveStorage,
					readFx: () =>
						Effect.sync(() => {
							readingSave = true;
						}).pipe(Effect.andThen(Effect.never)),
				},
			}),
		);
		await vi.waitFor(() => expect(readingSave).toBe(true));
		expect(storages.releaseResourcesFx).not.toHaveBeenCalled();
		await Effect.runPromise(Fiber.interrupt(fiber));
		expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"installation:test",
		]);
	});

	it.effect(
		"keeps interrupted initialization unsaved past autosave and starts normally on reopen",
		() =>
			Effect.gen(function* () {
				const storages = yield* Effect.promise(() => createStorages());
				const identityFx = yield* RuntimeIdentityFx;
				const startEntered = yield* Deferred.make<void>();
				const releaseStart = yield* Deferred.make<void>();
				const writeFx = vi.fn(storages.saveStorage.writeFx);
				const loadFx = createGameFx({
					packageId: storages.packageId,
					directoryStorage: storages.directoryStorage,
					saveStorage: {
						...storages.saveStorage,
						writeFx,
					},
				});
				const fiber = yield* Effect.forkChild(
					loadFx.pipe(
						Effect.provideService(
							RuntimeIdentityFx,
							Deferred.succeed(startEntered, undefined).pipe(
								Effect.andThen(Deferred.await(releaseStart)),
								Effect.andThen(identityFx),
							),
						),
					),
				);
				yield* Effect.gen(function* () {
					yield* Deferred.await(startEntered);
					// Cross two production autosave windows while identity acquisition remains suspended.
					yield* TestClock.adjust("10 minutes");
					expect(writeFx).not.toHaveBeenCalled();
					expect(storages.readSaved()).toBeNull();
				}).pipe(Effect.ensuring(Fiber.interrupt(fiber)));
				const exit = yield* Fiber.await(fiber);
				expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
				expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
					"installation:test",
				]);
				expect(writeFx).not.toHaveBeenCalled();
				expect(storages.readSaved()).toBeNull();

				const reopened = yield* loadFx;
				yield* Effect.gen(function* () {
					expect(reopened.getSnapshotFn().items).toHaveLength(1);
					expect(reopened.getSnapshotFn().templateUidBySpace).toEqual({
						0: "initial",
					});
					yield* TestClock.adjust("5 minutes");
					const bytes = storages.readSaved();
					expect(bytes).not.toBeNull();
					if (bytes === null) throw new Error("Expected initialized autosave bytes.");
					expect((yield* decodeSerakkiSaveFx(bytes)).state.items).toHaveLength(1);
				}).pipe(Effect.ensuring(reopened.disposeWithoutSaveFx.pipe(Effect.orDie)));
			}),
	);

	it("does not mark package validation failures as clearable save failures", async () => {
		const storages = await createStorages();
		const corruptStorage: GameDirectoryStorage = {
			...storages.directoryStorage,
			readFx: () =>
				Effect.succeed([
					{
						...storages.descriptor,
						config: {
							...testGameDirectoryConfig,
							meta: {
								...testGameDirectoryConfig.meta,
								id: "wrong-package",
							},
						},
						resources: [],
					},
				]),
		};
		const exit = await Effect.runPromiseExit(
			createGameFx({
				packageId: storages.packageId,
				directoryStorage: corruptStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isSuccess(exit)) throw new Error("Expected package validation failure.");
		const failure = Cause.findErrorOption(exit.cause);
		expect(Option.isSome(failure)).toBe(true);
		if (Option.isNone(failure)) throw new Error("Expected package failure.");
		expect(failure.value).not.toBeInstanceOf(GameSaveBootstrapError);
		expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"installation:test",
		]);
	});
});
