import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";

import { Cause, Deferred, Effect, Exit, Fiber, Option, Scope } from "effect";
import { TestClock } from "effect/testing";
import { it } from "@effect/vitest";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";

import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createGameFx as createGameFromPackageFx } from "~/installed-game/fx/createGameFx";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { installTestPngDecoder } from "~test/game-directory-support/fn/createTestPngBytes";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const encodeJsonFn = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

const createGameFx = ({
	directoryStorage,
	saveStorage,
	simpleModePreferences = {
		readFx: Effect.succeed(false),
		writeFx: () => Effect.void,
	},
	onboardingPreferences = {
		readFx: Effect.succeed(false),
		writeFx: () => Effect.void,
		readWriteRevisionFn: () => 0,
		acknowledgeIfUnchangedFx: () => Effect.void,
	},
	...props
}: Omit<createGameFromPackageFx.Props, "runRendererEffectFn"> & {
	readonly directoryStorage: GameDirectoryStorage;
	readonly saveStorage: GameSaveStorage;
	readonly simpleModePreferences?: SimpleModePreferences;
	readonly onboardingPreferences?: GameOnboardingPreferences;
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
			Effect.provideService(SimpleModePreferences, simpleModePreferences),
			Effect.provideService(GameSaveStorage, saveStorage),
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provideService(GameOnboardingPreferences, onboardingPreferences),
		);

const createActiveGameFx = (...args: Parameters<typeof createGameFx>) =>
	createGameFx(...args).pipe(
		Effect.tap((game) =>
			requestGameWorkerFx({
				game,
				request: {
					op: "session.activate",
					payload: {},
				},
			}),
		),
	);

const spawnWaterFn = async (game: Effect.Success<ReturnType<typeof createGameFx>>) => {
	await game.requestFn({
		op: "cheat.setEnabled",
		payload: {
			enabled: true,
		},
	});
	return game.requestFn({
		op: "cheat.spawnItem",
		payload: {
			itemUid: "water",
		},
	});
};

const createStorages = async (version = "1.0", introduction?: string) => {
	const releaseResourcesFx = vi.fn(() => Effect.void);
	const file: GameDirectoryStorage.InstalledFile = {
		resourceSessionId: "installation:test",
		packageId: testGameDirectoryConfig.meta.id,
		filename: "test-game",
		contentHash: "a".repeat(64),
		title: testGameDirectoryConfig.meta.title,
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
	it("joins accepted Entry and durable save before installed disposal without awaiting view delivery", async () => {
		const transport = await Effect.runPromise(
			createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
		);
		let holdViews = false;
		const withheld: GameWorkerProtocolSchema.Type[] = [];
		vi.stubGlobal(
			"Worker",
			vi.fn(function () {
				const worker = transport.createWorkerFn();
				worker.addEventListener("message", (event) => {
					if (!(event instanceof MessageEvent))
						throw new Error("Expected a Worker message.");
					const message = GameWorkerProtocolSchema.parse(event.data);
					if (message.kind !== "view" || !holdViews) return;
					withheld.push(message);
					event.stopImmediatePropagation();
				});
				return worker;
			}),
		);
		const storages = await createStorages();
		const preferences = Effect.runSync(
			createPreferencesFx({
				readFx: Effect.succeed(null),
				writeFx: () => Effect.void,
			}).pipe(Scope.provide(transportScope)),
		).gameOnboardingPreferences;
		const entered = Deferred.makeUnsafe<void>();
		const release = Deferred.makeUnsafe<void>();
		const game = await Effect.runPromise(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
				onboardingPreferences: {
					...preferences,
					acknowledgeIfUnchangedFx: (revision) =>
						Deferred.succeed(entered, undefined).pipe(
							Effect.andThen(Deferred.await(release)),
							Effect.andThen(preferences.acknowledgeIfUnchangedFx(revision)),
						),
				},
			}),
		);
		const worker = transport.workers[0];
		if (worker === undefined) throw new Error("Missing installed Worker.");
		const beforeEntry = game.getViewFn();
		holdViews = true;
		const acknowledgement = Effect.runFork(game.acknowledgeEntryFx);
		const closing = Effect.runFork(game.disposeFx);
		try {
			await vi.waitFor(() => {
				expect(
					worker.toHost.some(
						(message) =>
							message.kind === "reply" &&
							message.outcome.kind === "ok" &&
							message.outcome.result.op === "game.acknowledgeEntry" &&
							message.outcome.result.value.changed,
					),
				).toBe(true);
				expect(withheld.length).toBeGreaterThan(0);
			});
			await vi.waitFor(() => expect(Effect.runSync(Deferred.isDone(entered))).toBe(true));
			expect(game.getViewFn()).toBe(beforeEntry);
			expect(game.getViewFn().session.entrySeen).toBe(false);
			expect(closing.pollUnsafe()).toBeUndefined();
			expect(storages.releaseResourcesFx).not.toHaveBeenCalled();
			expect(
				worker.toWorker.some((message) => {
					const parsed = GameWorkerProtocolSchema.parse(message);
					return parsed.kind === "request" && parsed.operation.op === "session.close";
				}),
			).toBe(false);
			await Effect.runPromise(preferences.writeFx(false));
			Effect.runSync(Deferred.succeed(release, undefined));
			expect(await Effect.runPromise(Fiber.join(acknowledgement))).toBe(true);
			await Effect.runPromise(Fiber.join(closing));
			expect(Effect.runSync(preferences.readFx)).toBe(false);
			const saved = storages.readSaved();
			if (saved === null) throw new Error("Expected durable Entry acknowledgement.");
			expect(Effect.runSync(decodeSerakkiSaveFx(saved)).state.entrySeen).toBe(true);
			expect(game.getStatusFn().lifecycle).toBe("closed");
			expect(worker.terminated).toBe(true);
			expect(game.getViewFn()).toBe(beforeEntry);
			expect(storages.releaseResourcesFx).toHaveBeenCalledOnce();
		} finally {
			holdViews = false;
			for (const message of withheld)
				worker.dispatchEvent(
					new MessageEvent("message", {
						data: message,
					}),
				);
			Effect.runSync(Deferred.succeed(release, undefined));
			await Effect.runPromise(Fiber.await(acknowledgement));
			await Effect.runPromise(Fiber.await(closing));
			await Effect.runPromise(game.disposeWithoutSaveFx);
		}
	});

	it.effect("keeps new and restored sessions prepared until presentation activation", () =>
		Effect.gen(function* () {
			const transport = yield* createGameWorkerTransportFixtureFx();
			vi.stubGlobal("Worker", transport.Worker);
			const storages = yield* Effect.promise(() => createStorages());
			const loadFx = createGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			});
			for (const restoring of [
				false,
				true,
			]) {
				const game = yield* loadFx;
				yield* Effect.gen(function* () {
					expect(game.getStatusFn()).toMatchObject({
						lifecycle: "prepared",
						playback: {
							running: false,
						},
					});
					const time = game.getStatusFn().worldTime;
					yield* TestClock.adjust("1 hour");
					expect(game.getStatusFn().worldTime).toBe(time);
					if (!restoring) expect(storages.readSaved()).toBeNull();
					yield* requestGameWorkerFx({
						game,
						request: {
							op: "session.activate",
							payload: {},
						},
					});
					expect(game.getStatusFn()).toMatchObject({
						lifecycle: "active",
						playback: {
							running: false,
						},
					});
					yield* Effect.promise(() => game.setPauseReasonFn("board", false));
					expect(game.getStatusFn().playback.running).toBe(true);
				}).pipe(Effect.ensuring(game.disposeFx.pipe(Effect.orDie)));
			}
		}),
	);

	it("pins validated restore bytes and rejects missing, incompatible or invalid snapshots", async () => {
		const storages = await createStorages();
		const game = await Effect.runPromise(
			createActiveGameFx({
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
			const missingItemBytes = encodeJsonFn({
				...saved,
				state: {
					...saved.state,
					items: saved.state.items.map((item) => ({
						...item,
						itemUid: "missing",
					})),
				},
			});
			for (const rejected of [
				null,
				encodeJsonFn({
					invalid: true,
				}),
				encodeJsonFn({
					...saved,
					version: "2.0",
				}),
				missingItemBytes,
			]) {
				storages.setSaved(rejected);
				if (rejected === missingItemBytes) {
					expect(
						await Effect.runPromise(Effect.flip(game.prepareRestoreFx("manual"))),
					).toMatchObject({
						code: "admission-rejected",
					});
				} else {
					await expect(
						Effect.runPromise(game.prepareRestoreFx("manual")),
					).rejects.toThrow();
				}
				expect(storages.readSaved()).toEqual(rejected);
				expect(game.getFatalErrorFn()).toBeNull();
			}
		} finally {
			await Effect.runPromise(game.disposeWithoutSaveFx);
		}
	});

	let transportScope: Scope.Closeable;
	beforeEach(async () => {
		installTestPngDecoder();
		transportScope = Effect.runSync(Scope.make());
		const transport = await Effect.runPromise(
			createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
		);
		vi.stubGlobal("Worker", transport.Worker);
	});

	afterEach(async () => {
		await Effect.runPromise(Scope.close(transportScope, Exit.void));
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it("starts an admitted new game with authored introduction and restores without starting twice", async () => {
		const content = "# Welcome\n\nBuild **something**.\n\n- Have fun";
		const storages = await createStorages("1.0", content);
		let defaultSimpleMode = true;
		const loadFn = () =>
			Effect.runPromise(
				createActiveGameFx({
					packageId: storages.packageId,
					directoryStorage: storages.directoryStorage,
					saveStorage: storages.saveStorage,
					simpleModePreferences: {
						readFx: Effect.sync(() => defaultSimpleMode),
						writeFx: () => Effect.void,
					},
				}),
			);
		const game = await loadFn();
		let spawnedId: string | undefined;
		try {
			expect(
				(
					await game.requestFn({
						op: "board.read",
						payload: {},
					})
				).value,
			).toMatchObject({
				kind: "ready",
				board: {
					actors: [
						expect.any(Object),
					],
				},
			});
			spawnedId = (await spawnWaterFn(game)).itemId;
			expect(game.getStatusFn().simpleMode).toBe(true);
			await Effect.runPromise(game.flushSaveFx);
			expect(storages.readSaved()).not.toBeNull();
		} finally {
			await Effect.runPromise(game.disposeFx);
		}
		defaultSimpleMode = false;
		const restored = await loadFn();
		try {
			expect(restored.getStatusFn().simpleMode).toBe(true);
			await restored.requestFn({
				op: "game.setSimpleMode",
				payload: {
					enabled: false,
				},
			});
			const board = await restored.requestFn({
				op: "board.read",
				payload: {},
			});
			if (board.value.kind !== "ready") throw new Error("Expected restored Board.");
			expect(board.value.board.actors).toHaveLength(2);
			expect(board.value.board.actors.map(({ id }) => id)).toContain(spawnedId);
		} finally {
			await Effect.runPromise(restored.disposeFx);
		}
	});

	it("restores an older compatible minor save and stamps the current directory version", async () => {
		const storages = await createStorages("1.1");
		const first = await Effect.runPromise(
			createActiveGameFx({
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
			createActiveGameFx({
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
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
			}),
		);
		await spawnWaterFn(first);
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
				createActiveGameFx({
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
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage,
			}),
		);
		const resourceUrl = game.getResourceUrlFn("artwork:water");
		const spawned = await spawnWaterFn(game);

		await expect(Effect.runPromise(game.disposeFx)).rejects.toMatchObject({
			cause: {
				code: "save-failed",
			},
		});
		expect(writes).toBe(1);
		expect(storages.releaseResourcesFx).not.toHaveBeenCalled();
		expect(diagnosticWrites.some(({ event }) => event === "session-ended")).toBe(false);
		expect(game.getResourceUrlFn("artwork:water")).toBe(resourceUrl);
		expect(revokeObjectUrl).not.toHaveBeenCalled();
		await expect(
			game.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: "water",
				},
			}),
		).rejects.toMatchObject({
			code: "closing",
		});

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
		expect(decoded.state.items.map(({ id }) => id)).toContain(spawned.itemId);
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
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage,
			}),
		);
		await expect(Effect.runPromise(game.disposeFx)).rejects.toMatchObject({
			cause: {
				code: "save-failed",
			},
		});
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
			createActiveGameFx({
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
			createActiveGameFx({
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
				const loadFx = createActiveGameFx({
					packageId: storages.packageId,
					directoryStorage: storages.directoryStorage,
					saveStorage: {
						...storages.saveStorage,
						writeFx,
					},
				});
				const transport = yield* createGameWorkerTransportFixtureFx().pipe(
					Effect.provideService(
						RuntimeIdentityFx,
						Deferred.succeed(startEntered, undefined).pipe(
							Effect.andThen(Deferred.await(releaseStart)),
							Effect.andThen(identityFx),
						),
					),
				);
				vi.stubGlobal("Worker", transport.Worker);
				const fiber = yield* Effect.forkChild(loadFx);
				yield* Effect.gen(function* () {
					yield* Deferred.await(startEntered);
					// Cross two production autosave windows while identity acquisition remains suspended.
					yield* TestClock.adjust("10 minutes");
					expect(writeFx).not.toHaveBeenCalled();
					expect(storages.readSaved()).toBeNull();
				});
				yield* Fiber.interrupt(fiber);
				const exit = yield* Fiber.await(fiber);
				expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
				expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
					"installation:test",
				]);
				expect(writeFx).not.toHaveBeenCalled();
				expect(storages.readSaved()).toBeNull();

				const reopenedTransport = yield* createGameWorkerTransportFixtureFx();
				vi.stubGlobal("Worker", reopenedTransport.Worker);
				const reopened = yield* loadFx;
				yield* Effect.gen(function* () {
					const board = yield* requestGameWorkerFx({
						game: reopened,
						request: {
							op: "board.read",
							payload: {},
						},
					});
					expect(board.value).toMatchObject({
						kind: "ready",
						board: {
							actors: [
								expect.any(Object),
							],
						},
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
			createActiveGameFx({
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
