// long-file: 319 lines; createGameFx session settlement: Entry and save joins, presentation activation, Worker transport failure recovery, Current diagnosis and package-failure classification on the createGameFx.test fixture.
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { createPreferencesFx } from "~/settings/fx/createPreferencesFx";
import { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import { createTestPreferencesFx } from "~test/support/fx/createTestPreferencesFx";

import { Cause, Deferred, Effect, Exit, Fiber, Option, Scope } from "effect";
import { TestClock } from "effect/testing";
import { it } from "@effect/vitest";
import { describe, expect, vi } from "vitest";

import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import {
	GameDirectoryTestUids as U,
	testGameDirectoryConfig,
} from "~test/game-directory-support/fx/testGameDirectoryConfig";
import {
	createActiveGameFx,
	createStorages,
	createTestGameFx,
	installWorkerTransportFn,
} from "./createGameFx.test/fixture";

describe("createGameFx", () => {
	const readTransportScopeFn = installWorkerTransportFn();

	it("joins accepted Entry and durable save before installed disposal without awaiting view delivery", async () => {
		const transport = await Effect.runPromise(
			createGameWorkerTransportFixtureFx().pipe(Scope.provide(readTransportScopeFn())),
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
		const host = Effect.runSync(
			createPreferencesFx({
				schema: PlayerPreferencesSchema,
				readFx: Effect.succeed(null),
				writeFx: () => Effect.void,
			}).pipe(Scope.provide(readTransportScopeFn())),
		);
		const preferences = Effect.runSync(createTestPreferencesFx(host));
		const entered = Deferred.makeUnsafe<void>();
		const release = Deferred.makeUnsafe<void>();
		const game = await Effect.runPromise(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
				preferences: {
					...preferences,
					acknowledgeTutorialIfUnchangedFx: (revision) =>
						Deferred.succeed(entered, undefined).pipe(
							Effect.andThen(Deferred.await(release)),
							Effect.andThen(preferences.acknowledgeTutorialIfUnchangedFx(revision)),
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
			await Effect.runPromise(
				preferences.updateFx({
					tutorialSeen: false,
				}),
			);
			Effect.runSync(Deferred.succeed(release, undefined));
			expect(await Effect.runPromise(Fiber.join(acknowledgement))).toBe(true);
			await Effect.runPromise(Fiber.join(closing));
			expect(Effect.runSync(host.readFx).tutorialSeen).toBe(false);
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
			const loadFx = createTestGameFx({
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
					const time = game.getStatusFn().timeOfDayMs;
					yield* TestClock.adjust("1 hour");
					expect(game.getStatusFn().timeOfDayMs).toBe(time);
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

		await expect(Effect.runPromise(createTestGameFx(loadProps))).rejects.toMatchObject({
			code: "outcome-unknown",
		});
		vi.stubGlobal("Worker", Worker);
		const restored = await Effect.runPromise(createTestGameFx(loadProps));
		await Effect.runPromise(restored.disposeWithoutSaveFx);

		expect(writeFx).not.toHaveBeenCalled();
		expect(storages.readClearCount()).toBe(0);
		expect(storages.readSaved()).toEqual(bytes);
	});

	it("identifies Current as the cause when its configured home is missing from State", async () => {
		const storages = await createStorages();
		const currentSpace = 1;
		const bytes = encodeSerakkiSaveFn({
			version: storages.descriptor.version,
			checkpoint: {
				sequence: 0,
				identityCursor: 1,
				random: [
					1,
					2,
					3,
					4,
				],
				state: {
					timeOfDayMs: testGameDirectoryConfig.start.timeOfDayMs,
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
				createTestGameFx({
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
