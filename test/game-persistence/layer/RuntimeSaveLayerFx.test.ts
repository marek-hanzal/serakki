import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Cause, Deferred, Effect, Fiber, Layer } from "effect";
import { TestClock } from "effect/testing";
import { describe, expect, it } from "@effect/vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";

import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";
import { RuntimeSaveLayerFx } from "~/game-persistence/layer/RuntimeSaveLayerFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { emitCompletedEventFx } from "~test/game-session/fx/createGameSession.test/fixture";

describe("RuntimeSaveLayerFx", () => {
	it.effect(
		"serializes explicit snapshots with autosave and writes unchanged manual snapshots",
		() => {
			const writes: string[] = [];
			const core = GameRuntimeLayerFx({
				config: prepareGameConfigFn(createJobTestConfig()),
			});
			return Effect.gen(function* () {
				const entered = yield* Deferred.make<void>();
				const release = yield* Deferred.make<void>();
				const save = RuntimeSaveLayerFx({
					intervalMs: 60_000,
					saveFx: () =>
						Effect.sync(() => {
							writes.push("auto");
						}),
				}).pipe(Layer.provide(core));
				yield* Effect.gen(function* () {
					const coordinator = yield* RuntimeSaveFx;
					const manual = yield* Effect.forkChild(
						coordinator.saveSnapshotFx(() =>
							Effect.gen(function* () {
								writes.push("manual-start");
								yield* Deferred.succeed(entered, undefined);
								yield* Deferred.await(release);
								writes.push("manual-end");
							}),
						),
					);
					yield* Deferred.await(entered);
					const auto = yield* Effect.forkChild(coordinator.flush);
					yield* Effect.yieldNow;
					expect(writes).toEqual([
						"manual-start",
					]);
					yield* Deferred.succeed(release, undefined);
					yield* Fiber.join(manual);
					yield* Fiber.join(auto);
					yield* coordinator.saveSnapshotFx(() =>
						Effect.sync(() => {
							writes.push("manual-again");
						}),
					);
					expect(writes).toEqual([
						"manual-start",
						"manual-end",
						"auto",
						"manual-again",
					]);
					yield* coordinator.discard;
				}).pipe(Effect.provide(Layer.merge(core, save)));
			});
		},
	);

	it("preserves an exact mixed autosave Cause", async () => {
		const mixedCause = Cause.combine(
			Cause.fail(new Error("save typed failure")),
			Cause.die(new Error("save defect")),
		);
		const releaseWrite = Effect.runSync(Deferred.make<void>());
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			startPaused: true,
			save: {
				intervalMs: 0,
				writeFx: () =>
					Deferred.await(releaseWrite).pipe(Effect.andThen(Effect.failCause(mixedCause))),
			},
		});
		let publishFatal:
			| ((fatal: NonNullable<ReturnType<typeof session.getFatalErrorFn>>) => void)
			| undefined;
		const fatalObserved = new Promise<NonNullable<ReturnType<typeof session.getFatalErrorFn>>>(
			(resolve) => {
				publishFatal = resolve;
			},
		);
		const unsubscribe = session.subscribeFatalErrorFn(() => {
			const fatal = session.getFatalErrorFn();
			if (fatal !== null) publishFatal?.(fatal);
		});

		try {
			Effect.runSync(Deferred.succeed(releaseWrite, undefined));
			expect((await fatalObserved).cause).toBe(mixedCause);
		} finally {
			unsubscribe();
			await Effect.runPromise(session.disposeWithoutSaveFx);
		}
	});

	it("freezes the session exactly once after an autosave failure", async () => {
		let writes = 0;
		const releaseWrite = Effect.runSync(Deferred.make<void>());
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			startPaused: true,
			save: {
				intervalMs: 0,
				writeFx: () =>
					Effect.sync(() => {
						writes += 1;
					}).pipe(
						Effect.andThen(Deferred.await(releaseWrite)),
						Effect.andThen(Effect.fail(new Error("save failed"))),
					),
			},
		});
		let markFatalObserved: (() => void) | undefined;
		const fatalObserved = new Promise<void>((resolve) => {
			markFatalObserved = resolve;
		});
		const unsubscribe = session.subscribeFatalErrorFn(() => {
			markFatalObserved?.();
		});
		try {
			Effect.runSync(Deferred.succeed(releaseWrite, undefined));
			await fatalObserved;
			expect(writes).toBe(1);
			expect(session.getFatalErrorFn()?.source).toBe("autosave");
			await expect(Effect.runPromise(session.runFx(Effect.void))).rejects.toMatchObject({
				_tag: "GameSessionNotRunningError",
				state: "frozen",
			});
		} finally {
			unsubscribe();
			await expect(Effect.runPromise(session.disposeFx)).rejects.toThrow("save failed");
		}
	});

	it("makes concurrent dispose callers await the same final cleanup", async () => {
		let markSaveStarted: (() => void) | undefined;
		let releaseSave: (() => void) | undefined;
		let writes = 0;
		const saveStarted = new Promise<void>((resolve) => {
			markSaveStarted = resolve;
		});
		const saveGate = new Promise<void>((resolve) => {
			releaseSave = resolve;
		});
		const completions: string[] = [];
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			startPaused: true,
			save: {
				intervalMs: 60_000,
				writeFx: () =>
					Effect.promise(async () => {
						writes += 1;
						markSaveStarted?.();
						await saveGate;
						completions.push("save completed");
					}),
			},
		});

		const first = Effect.runPromise(session.disposeFx);
		await saveStarted;
		const second = Effect.runPromise(session.disposeFx).then(() => {
			completions.push("second dispose completed");
		});

		try {
			expect(writes).toBe(1);
		} finally {
			releaseSave?.();
			await Promise.all([
				first,
				second,
			]);
		}
		expect(completions).toEqual([
			"save completed",
			"second dispose completed",
		]);
	});
});

it.effect("does not deduplicate a snapshot skipped while saving is disabled", () => {
	let enabled = false;
	const saves: CheckpointSchema.Type[] = [];
	const core = GameRuntimeLayerFx({
		config: prepareGameConfigFn(createJobTestConfig()),
	});
	const save = RuntimeSaveLayerFx({
		intervalMs: 15,
		isEnabledFn: () => enabled,
		saveFx: (state) =>
			Effect.sync(() => {
				saves.push(state);
			}),
	}).pipe(Layer.provide(core));

	return Effect.gen(function* () {
		const runtimeSave = yield* RuntimeSaveFx;
		yield* spawnItemFx({
			itemUid: U.water,
			spaceUid: U.home,
			position: {
				x: 0,
				y: 0,
			},
		});
		yield* TestClock.adjust(15);
		yield* runtimeSave.flush;
		expect(saves).toHaveLength(0);

		enabled = true;
		yield* runtimeSave.flush;
		expect(saves).toHaveLength(1);
		expect(saves[0]?.state.items).toHaveLength(1);
		yield* runtimeSave.flush;
		expect(saves).toHaveLength(1);
		yield* runtimeSave.discard;
	}).pipe(Effect.provide(Layer.merge(core, save)));
});
it.effect("coalesces committed snapshots and ignores failed mutations", () => {
	const saves: CheckpointSchema.Type[] = [];
	const core = GameRuntimeLayerFx({
		config: prepareGameConfigFn(createJobTestConfig()),
	});
	const save = RuntimeSaveLayerFx({
		intervalMs: 15,
		saveFx: (state) =>
			Effect.sync(() => {
				saves.push(state);
			}),
	}).pipe(Layer.provide(core));

	return Effect.gen(function* () {
		const runtimeSave = yield* RuntimeSaveFx;
		const first = yield* spawnItemFx({
			itemUid: U.water,
			spaceUid: U.home,
			position: {
				x: 0,
				y: 0,
			},
		});
		yield* spawnItemFx({
			itemUid: U.water,
			spaceUid: U.home,
			position: {
				x: 1,
				y: 0,
			},
		});

		yield* TestClock.adjust(15);
		expect(saves).toHaveLength(1);
		expect(saves[0]?.state.items).toHaveLength(2);
		const runtime = yield* readRuntimeFx();
		for (const item of saves[0]?.state.items ?? []) {
			expect(item.revision).toBe(runtime.items.find(({ id }) => id === item.id)?.revision);
		}

		const failure = yield* removeRuntimeItemForTestFx({
			itemId: first.id,
			revision: Number.MAX_SAFE_INTEGER,
		}).pipe(Effect.flip);
		expect(failure).toBeDefined();
		yield* runtimeSave.flush;
		expect(saves).toHaveLength(1);
		yield* runtimeSave.discard;
	}).pipe(Effect.provide(Layer.merge(core, save)));
});
it.effect(
	"coalesces event-only checkpoint traffic without postponing the bounded autosave window",
	() => {
		const savedItemCounts: number[] = [];
		const core = GameRuntimeLayerFx({
			config: prepareGameConfigFn(createJobTestConfig()),
		});
		const save = RuntimeSaveLayerFx({
			intervalMs: 40,
			saveFx: (state) =>
				Effect.sync(() => {
					savedItemCounts.push(state.state.items.length);
				}),
		}).pipe(Layer.provide(core));

		return Effect.gen(function* () {
			const runtimeSave = yield* RuntimeSaveFx;
			yield* TestClock.adjust(40);
			expect(savedItemCounts).toEqual([
				0,
			]);

			const owner = yield* spawnItemFx({
				itemUid: U.forge,
				spaceUid: U.home,
				position: {
					x: 0,
					y: 0,
				},
			});

			yield* TestClock.adjust(15);
			yield* emitCompletedEventFx(owner.id);
			yield* TestClock.adjust(15);
			yield* emitCompletedEventFx(owner.id);
			yield* TestClock.adjust(9);
			yield* emitCompletedEventFx(owner.id);
			expect(savedItemCounts).toEqual([
				0,
			]);

			yield* TestClock.adjust(1);
			expect(savedItemCounts).toEqual([
				0,
				1,
			]);

			yield* emitCompletedEventFx(owner.id);
			yield* TestClock.adjust(60);
			expect(savedItemCounts).toEqual([
				0,
				1,
				1,
			]);
			yield* runtimeSave.discard;
		}).pipe(Effect.provide(Layer.merge(core, save)));
	},
);
it("serializes autosave and explicit flush so an older write cannot win", async () => {
	const savedItemCounts: number[] = [];
	let releaseFirstSave: (() => void) | undefined;
	let markFirstSaveStarted: (() => void) | undefined;
	const firstSaveStarted = new Promise<void>((resolve) => {
		markFirstSaveStarted = resolve;
	});
	const firstSaveGate = new Promise<void>((resolve) => {
		releaseFirstSave = resolve;
	});
	const session = await createTestGameSession({
		config: prepareGameConfigFn(createJobTestConfig()),
		startPaused: true,
		save: {
			intervalMs: 0,
			writeFx: (state) =>
				Effect.promise(async () => {
					if (state.state.items.length === 1) {
						markFirstSaveStarted?.();
						await firstSaveGate;
					}
					savedItemCounts.push(state.state.items.length);
				}),
		},
	});

	try {
		await Effect.runPromise(
			session.runFx(
				spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				}),
			),
		);
		await firstSaveStarted;
		await Effect.runPromise(
			session.runFx(
				spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				}),
			),
		);

		const flush = Effect.runPromise(session.flushSaveFx);
		releaseFirstSave?.();
		await flush;

		expect(savedItemCounts).toEqual([
			0,
			1,
			2,
		]);
	} finally {
		releaseFirstSave?.();
		await Effect.runPromise(session.disposeFx);
	}
});
it("closes command admission before starting a slow final save", async () => {
	const saves: CheckpointSchema.Type[] = [];
	const commandStarted = Effect.runSync(Deferred.make<void>());
	const releaseCommand = Effect.runSync(Deferred.make<void>());
	let markSaveStarted: (() => void) | undefined;
	let releaseSave: (() => void) | undefined;
	const saveStarted = new Promise<void>((resolve) => {
		markSaveStarted = resolve;
	});
	const saveGate = new Promise<void>((resolve) => {
		releaseSave = resolve;
	});
	const session = await createTestGameSession({
		config: prepareGameConfigFn(createJobTestConfig()),
		startPaused: true,
		save: {
			intervalMs: 60_000,
			writeFx: (state) =>
				Effect.promise(async () => {
					saves.push(state);
					markSaveStarted?.();
					await saveGate;
				}),
		},
	});
	const command = Effect.runPromise(
		session.runFx(
			Deferred.succeed(commandStarted, undefined).pipe(
				Effect.andThen(Deferred.await(releaseCommand)),
				Effect.andThen(
					spawnItemFx({
						itemUid: U.water,
						spaceUid: U.home,
						position: {
							x: 0,
							y: 0,
						},
					}),
				),
			),
		),
	).then(
		() => "completed" as const,
		() => "interrupted" as const,
	);
	await Effect.runPromise(Deferred.await(commandStarted));

	const dispose = Effect.runPromise(session.disposeFx);
	await saveStarted;
	Effect.runSync(Deferred.succeed(releaseCommand, undefined));
	try {
		expect(await command).toBe("interrupted");
	} finally {
		releaseSave?.();
		await dispose;
	}

	expect(saves).toHaveLength(1);
	expect(saves[0]?.state.items).toHaveLength(0);
});
