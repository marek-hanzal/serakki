import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import { SimpleModePreferenceAtom } from "~/application-settings/atom/SimpleModePreferenceAtom";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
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

import { Cause, Deferred, Effect, Exit, Fiber, Layer, Option, Scope } from "effect";
import { TestClock } from "effect/testing";
import { it } from "@effect/vitest";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";

import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createGameFx as createGameFromPackageFx } from "~/installed-game/fx/createGameFx";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import * as RuntimeIds from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import {
	GameDirectoryTestUids as U,
	testGameDirectoryConfig,
} from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { installTestPngDecoder } from "~test/game-directory-support/fn/createTestPngBytes";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const encodeJsonFn = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

const createGameFx = ({
	directoryStorage,
	saveStorage,
	registry = AtomRegistry.make(),
	cheatPreferences = {
		readFx: Effect.succeed(false),
		writeFx: () => Effect.void,
	},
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
	readonly registry?: AtomRegistry.AtomRegistry;
	readonly cheatPreferences?: CheatAvailabilityPreferences;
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
			Effect.provideService(AtomRegistry.AtomRegistry, registry),
			Effect.provideService(CheatAvailabilityPreferences, cheatPreferences),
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
		op: "session.preferences",
		payload: {
			simpleMode: false,
			cheats: true,
		},
	});
	return game.requestFn({
		op: "cheat.spawnItem",
		payload: {
			itemUid: U.water,
		},
	});
};

const createStorages = async (version = "1.0", introduction?: string) => {
	const releaseResourcesFx = vi.fn(() => Effect.void);
	const file: GameDirectoryStorage.InstalledFile = {
		resourceSessionId: "installation:test",
		packageId: testGameDirectoryConfig.meta.id,
		contentHash: "a".repeat(64),
		title: testGameDirectoryConfig.meta.title,
		version,
		serakki: SerakkiAppVersion,
		config: compileGameConfigFn({
			...testGameDirectoryConfig,
			meta: {
				...testGameDirectoryConfig.meta,
				introduction,
			},
		}),
		resources: [
			{
				uid: U.hero,
				type: "image",
				url: "serakki://test/hero",
			},
			{
				uid: U.waterArtwork,
				type: "artwork",
				url: "serakki://test/asset-water",
			},
		],
		source: "user",
		overridesBundled: false,
	};
	const directoryStorage: GameDirectoryStorage = {
		...UnusedGameDirectoryStorage,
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
				const worker = new transport.Worker();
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
			expect(Effect.runSync(decodeSerakkiSaveFx(saved)).checkpoint.state.entrySeen).toBe(
				true,
			);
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
			await game.requestFn({
				op: "save.flush",
				payload: {},
			});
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
				checkpoint: {
					...saved.checkpoint,
					state: {
						...saved.checkpoint.state,
						items: saved.checkpoint.state.items.map((item) => ({
							...item,
							itemUid: 999991,
						})),
					},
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

	it("uses current global preferences during drag and restore while preserving world and cheat history", async () => {
		const storages = await createStorages("1.0", "# Welcome");
		const registry = AtomRegistry.make();
		const scope = Effect.runSync(Scope.make());
		const preferences = await Effect.runPromise(
			createPreferencesFx({
				readFx: Effect.succeed(null),
				writeFx: () => Effect.void,
			}).pipe(Scope.provide(scope)),
		);
		const selectFn = async (simpleMode: boolean, cheats: boolean) => {
			await Effect.runPromise(preferences.simpleModePreferences.writeFx(simpleMode));
			registry.set(SimpleModePreferenceAtom, simpleMode);
			await Effect.runPromise(preferences.cheatPreferences.writeFx(cheats));
			registry.set(CheatAvailabilityAtom, cheats);
		};
		const loadFn = () =>
			Effect.runPromise(
				createActiveGameFx({
					packageId: storages.packageId,
					directoryStorage: storages.directoryStorage,
					saveStorage: storages.saveStorage,
					simpleModePreferences: preferences.simpleModePreferences,
					cheatPreferences: preferences.cheatPreferences,
					registry,
				}),
			);
		const readAssistanceFn = async (game: Awaited<ReturnType<typeof loadFn>>) => {
			const stopFn = game.observeBoardFn();
			const board = await game.requestFn({
				op: "board.read",
				payload: {},
			});
			if (board.value.kind !== "ready") throw new Error("Expected ready Board.");
			const source = board.value.board.actors[0];
			if (source === undefined) throw new Error("Expected initial Water.");
			const interactionId = game.allocateInteractionIdFn();
			await game.requestFn({
				op: "interaction.start",
				payload: {
					origin: {
						kind: "tool",
					},
					interactionId,
					source: {
						itemId: source.id,
						itemUid: source.itemUid,
						location: {
							space: board.value.board.space,
							position: source.position,
						},
					},
				},
			});
			return {
				stopFn,
				interactionId,
			};
		};
		let game: Awaited<ReturnType<typeof loadFn>> | undefined;
		try {
			await selectFn(true, true);
			game = await loadFn();
			const first = game;
			const drag = await readAssistanceFn(first);
			const assistanceFn = (activeGame: typeof first) => {
				const interaction = activeGame.getViewFn().view.interaction;
				return interaction?.state === "active" ? interaction.assistance.enabled : undefined;
			};
			await vi.waitFor(() => expect(assistanceFn(first)).toBe(true));
			await selectFn(false, false);
			await vi.waitFor(() => {
				expect(first.getStatusFn().cheats.enabled).toBe(false);
				expect(assistanceFn(first)).toBe(false);
				expect(first.getViewFn().view.interaction?.interactionId).toBe(drag.interactionId);
			});
			await expect(
				first.requestFn({
					op: "cheat.spawnItem",
					payload: {
						itemUid: U.water,
					},
				}),
			).rejects.toMatchObject({
				code: "cheats-disabled",
			});
			await selectFn(true, true);
			await vi.waitFor(() => expect(assistanceFn(first)).toBe(true));
			await first.requestFn({
				op: "interaction.cancel",
				payload: {
					interactionId: drag.interactionId,
				},
			});
			drag.stopFn();
			const spawned = await first.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: U.water,
				},
			});
			await first.requestFn({
				op: "cheat.setSpeedUp",
				payload: {
					enabled: true,
				},
			});
			await first.requestFn({
				op: "save.flush",
				payload: {},
			});
			const bytes = storages.readSaved();
			if (bytes === null) throw new Error("Expected saved world.");
			const saved = await Effect.runPromise(decodeSerakkiSaveFx(bytes));
			expect(saved.checkpoint.state).not.toHaveProperty("simpleMode");
			expect(saved.checkpoint.state.cheats).toEqual({
				everEnabled: true,
				speedUpGameplay: true,
			});
			await Effect.runPromise(first.disposeFx);
			game = undefined;
			await selectFn(false, false);
			game = await loadFn();
			const restored = game;
			expect(restored.getStatusFn().cheats).toEqual({
				enabled: false,
				everEnabled: true,
				speedUpGameplay: true,
			});
			expect(restored.getStatusFn().playback.speedMultiplier).toBe(1);
			const restoredDrag = await readAssistanceFn(restored);
			await vi.waitFor(() => expect(assistanceFn(restored)).toBe(false));
			const board = await restored.requestFn({
				op: "board.read",
				payload: {},
			});
			if (board.value.kind !== "ready") throw new Error("Expected restored Board.");
			expect(board.value.board.actors).toHaveLength(2);
			expect(board.value.board.actors.map(({ id }) => id)).toContain(spawned.itemId);
			await selectFn(true, true);
			await vi.waitFor(() => {
				expect(restored.getStatusFn().cheats.enabled).toBe(true);
				expect(assistanceFn(restored)).toBe(true);
			});
			await restored.requestFn({
				op: "interaction.cancel",
				payload: {
					interactionId: restoredDrag.interactionId,
				},
			});
			restoredDrag.stopFn();
		} finally {
			if (game !== undefined) await Effect.runPromise(game.disposeFx);
			registry.dispose();
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	});

	it("keeps an accepted global setting when it settles during Game bootstrap", async () => {
		const storages = await createStorages("1.0");
		const scope = Effect.runSync(Scope.make());
		const preferences = await Effect.runPromise(
			createPreferencesFx({
				readFx: Effect.succeed(null),
				writeFx: () => Effect.void,
			}).pipe(Scope.provide(scope)),
		);
		const registry = RendererAtomRegistry;
		const cheatRead = Promise.withResolvers<void>();
		const releaseCheatRead = Promise.withResolvers<void>();
		const writeAcknowledged = Promise.withResolvers<void>();
		await Effect.runPromise(
			RendererRuntime.installFx(
				Layer.succeed(SimpleModePreferences, {
					readFx: preferences.simpleModePreferences.readFx,
					writeFx: (selected) =>
						preferences.simpleModePreferences
							.writeFx(selected)
							.pipe(Effect.andThen(Effect.promise(() => writeAcknowledged.promise))),
				}),
			),
		);
		const unmountFn = registry.mount(SettingsCommandAtom);
		const opening = Effect.runPromise(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
				registry,
				simpleModePreferences: preferences.simpleModePreferences,
				cheatPreferences: {
					readFx: Effect.promise(() => {
						cheatRead.resolve();
						return releaseCheatRead.promise;
					}).pipe(Effect.andThen(preferences.cheatPreferences.readFx)),
					writeFx: preferences.cheatPreferences.writeFx,
				},
			}),
		);
		let game: Awaited<typeof opening> | undefined;
		try {
			await cheatRead.promise;
			registry.set(SettingsCommandAtom, {
				action: "simple-mode",
				enabled: true,
			});
			await vi.waitFor(async () =>
				expect(await Effect.runPromise(preferences.simpleModePreferences.readFx)).toBe(
					true,
				),
			);
			expect(registry.get(SimpleModePreferenceAtom)).toBe(false);
			unmountFn();
			writeAcknowledged.resolve();
			await vi.waitFor(() => expect(registry.get(SimpleModePreferenceAtom)).toBe(true));
			releaseCheatRead.resolve();
			game = await opening;
			expect(await Effect.runPromise(preferences.simpleModePreferences.readFx)).toBe(true);
			expect(registry.get(SimpleModePreferenceAtom)).toBe(true);
			const stopBoardFn = game.observeBoardFn();
			const board = await game.requestFn({
				op: "board.read",
				payload: {},
			});
			if (board.value.kind !== "ready") throw new Error("Expected ready Board.");
			const source = board.value.board.actors[0];
			if (source === undefined) throw new Error("Expected Water.");
			const interactionId = game.allocateInteractionIdFn();
			await game.requestFn({
				op: "interaction.start",
				payload: {
					origin: {
						kind: "tool",
					},
					interactionId,
					source: {
						itemId: source.id,
						itemUid: source.itemUid,
						location: {
							space: board.value.board.space,
							position: source.position,
						},
					},
				},
			});
			const current = game;
			await vi.waitFor(() =>
				expect(current.getViewFn().view.interaction).toMatchObject({
					state: "active",
					assistance: {
						enabled: true,
					},
				}),
			);
			await game.requestFn({
				op: "interaction.cancel",
				payload: {
					interactionId,
				},
			});
			stopBoardFn();
		} finally {
			writeAcknowledged.resolve();
			releaseCheatRead.resolve();
			const opened = game ?? (await opening);
			await Effect.runPromise(opened.disposeWithoutSaveFx);
			unmountFn();
			await RendererRuntime.dispose();
			await Effect.runPromise(Scope.close(scope, Exit.void));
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
		const resourceUrl = game.getResourceUrlFn(U.waterArtwork);
		const spawned = await spawnWaterFn(game);

		await expect(Effect.runPromise(game.disposeFx)).rejects.toMatchObject({
			cause: {
				code: "save-failed",
			},
		});
		expect(writes).toBe(1);
		expect(storages.releaseResourcesFx).not.toHaveBeenCalled();
		expect(diagnosticWrites.some(({ event }) => event === "session-ended")).toBe(false);
		expect(game.getResourceUrlFn(U.waterArtwork)).toBe(resourceUrl);
		expect(revokeObjectUrl).not.toHaveBeenCalled();
		await expect(
			game.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: U.water,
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
		expect(() => game.getResourceUrlFn(U.waterArtwork)).toThrow(
			`Game resource ${U.waterArtwork} is unavailable.`,
		);
		const saved = storages.readSaved();
		expect(saved).not.toBeNull();
		if (saved === null) throw new Error("Expected the retried save bytes.");
		const decoded = await Effect.runPromise(decodeSerakkiSaveFx(saved));
		expect(decoded.checkpoint.state.items.map(({ id }) => id)).toContain(spawned.itemId);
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
		expect(() => game.getResourceUrlFn(U.waterArtwork)).toThrow(
			`Game resource ${U.waterArtwork} is unavailable.`,
		);
	});

	it("rejects an invalid save before constructing or starting a partial game session", async () => {
		const storages = await createStorages();
		storages.setSaved(
			encodeJsonFn({
				version: "not-a-version",
				serakki: SerakkiAppVersion,
				checkpoint: {},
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

	it("leaves a healthy Current recoverable through ordinary load after Worker transport failure", async () => {
		const storages = await createStorages();
		const loadProps = {
			packageId: storages.packageId,
			directoryStorage: storages.directoryStorage,
			saveStorage: storages.saveStorage,
		};
		const first = await Effect.runPromise(createActiveGameFx(loadProps));
		await Effect.runPromise(first.disposeFx);
		const bytes = storages.readSaved();
		if (bytes === null) throw new Error("Expected Current save bytes.");
		const writeFx = vi.spyOn(storages.saveStorage, "writeFx");
		const Worker = globalThis.Worker;
		vi.stubGlobal(
			"Worker",
			class extends Worker {
				override postMessage(message: unknown) {
					const parsed = GameWorkerProtocolSchema.parse(message);
					if (parsed.kind === "request" && parsed.operation.op === "session.open") {
						expect(parsed.operation.payload.initial.kind).toBe("restore");
						queueMicrotask(() => this.dispatchEvent(new Event("error")));
						return;
					}
					super.postMessage(message);
				}
			},
		);

		await expect(Effect.runPromise(createGameFx(loadProps))).rejects.toMatchObject({
			code: "outcome-unknown",
		});
		vi.stubGlobal("Worker", Worker);
		const restored = await Effect.runPromise(createGameFx(loadProps));
		await Effect.runPromise(restored.disposeWithoutSaveFx);

		expect(writeFx).not.toHaveBeenCalled();
		expect(storages.readClearCount()).toBe(0);
		expect(storages.readSaved()).toEqual(bytes);
	});

	it("identifies Current as the cause when its configured home is missing from State", async () => {
		const storages = await createStorages();
		const allocator = Effect.runSync(makeRuntimeIdAllocatorFx());
		const currentSpace = Effect.runSync(allocator.issue);
		const bytes = encodeSerakkiSaveFn({
			version: storages.descriptor.version,
			checkpoint: {
				sequence: 0,
				identityCursor: Effect.runSync(allocator.readCursor),
				random: [
					1,
					2,
					3,
					4,
				],
				state: {
					time: testGameDirectoryConfig.start.time,
					cheats: {
						everEnabled: false,
						speedUpGameplay: false,
					},
					currentSpace,
					spaces: [
						{
							id: currentSpace,
							ownerId: 0,
							creatingDef: U.room7,
							activeDef: U.room7,
						},
					],
					items: [],
					jobs: [],
				},
			},
		});
		storages.setSaved(bytes);

		await expect(
			Effect.runPromise(
				createGameFx({
					packageId: storages.packageId,
					directoryStorage: storages.directoryStorage,
					saveStorage: storages.saveStorage,
				}),
			),
		).rejects.toMatchObject({
			_tag: "GameSaveBootstrapError",
			cause: {
				code: "saved-state-rejected",
			},
			saveKey: storages.saveKey,
		});
		expect(storages.readClearCount()).toBe(0);
		expect(storages.readSaved()).toEqual(bytes);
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
				const makeAllocatorFx = RuntimeIds.makeRuntimeIdAllocatorFx;
				const allocation = vi
					.spyOn(RuntimeIds, "makeRuntimeIdAllocatorFx")
					.mockImplementationOnce((cursor) =>
						Deferred.succeed(startEntered, undefined).pipe(
							Effect.andThen(Deferred.await(releaseStart)),
							Effect.andThen(makeAllocatorFx(cursor)),
						),
					);
				const transport = yield* createGameWorkerTransportFixtureFx();
				vi.stubGlobal("Worker", transport.Worker);
				const fiber = yield* Effect.forkChild(loadFx);
				yield* Effect.gen(function* () {
					yield* Deferred.await(startEntered);
					// Cross two production autosave windows while identity acquisition remains suspended.
					yield* TestClock.adjust("10 minutes");
					expect(writeFx).not.toHaveBeenCalled();
					expect(storages.readSaved()).toBeNull();
				});
				yield* Fiber.interrupt(fiber).pipe(
					Effect.ensuring(Effect.sync(() => allocation.mockRestore())),
				);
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
					expect((yield* decodeSerakkiSaveFx(bytes)).checkpoint.state.items).toHaveLength(
						1,
					);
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
						config: compileGameConfigFn({
							...testGameDirectoryConfig,
							meta: {
								...testGameDirectoryConfig.meta,
								id: "wrong-package",
							},
						}),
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
