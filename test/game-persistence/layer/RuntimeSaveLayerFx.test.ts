import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Cause, Deferred, Effect, Fiber, Layer } from "effect";
import { TestClock } from "effect/testing";
import { describe, expect, it } from "@effect/vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";

import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";
import { RuntimeSaveLayerFx } from "~/game-persistence/layer/RuntimeSaveLayerFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";

const emitCompletedEventFx = (jobId: string) =>
	modifyRuntimeFx((runtime) =>
		Effect.succeed([
			undefined,
			runtime,
			[
				{
					type: GameEventEnumSchema.enum.JobCompleted,
					space: 0,
					itemUid: "owner",
					jobId,
					ownerItemId: "owner:save",
					lineUid: "line:save",
				},
			],
		] as const),
	);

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
			tickIntervalMs: 60_000,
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
			expect(Cause.hasFails(mixedCause)).toBe(true);
			expect(Cause.hasDies(mixedCause)).toBe(true);
		} finally {
			unsubscribe();
			await Effect.runPromise(session.disposeWithoutSaveFx);
		}
	});

	it("preserves the full autosave Cause when the writer defects", async () => {
		const releaseWrite = Effect.runSync(Deferred.make<void>());
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
			save: {
				intervalMs: 0,
				writeFx: () =>
					Deferred.await(releaseWrite).pipe(
						Effect.andThen(Effect.die(new Error("save defect"))),
					),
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
			const cause = (await fatalObserved).cause;
			expect(Cause.isCause(cause)).toBe(true);
			expect(Cause.isCause(cause) && Cause.hasDies(cause)).toBe(true);
		} finally {
			unsubscribe();
			await expect(Effect.runPromise(session.disposeFx)).rejects.toThrow("save defect");
		}
	});

	it("freezes the session exactly once after an autosave failure", async () => {
		let writes = 0;
		const releaseWrite = Effect.runSync(Deferred.make<void>());
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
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
			await expect(session.runFn(Effect.void)).rejects.toMatchObject({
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
			tickIntervalMs: 60_000,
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
	const saves: StateSchema.Type[] = [];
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
			id: "runtime:save:admission",
			itemUid: "water",
			location: {
				scope: "board" as const,
				space: 0,
				position: {
					x: 0,
					y: 0,
				},
			},
		});
		yield* TestClock.adjust(15);
		yield* runtimeSave.flush;
		expect(saves).toHaveLength(0);

		enabled = true;
		yield* runtimeSave.flush;
		expect(saves).toHaveLength(1);
		expect(saves[0]?.items).toHaveLength(1);
		yield* runtimeSave.flush;
		expect(saves).toHaveLength(1);
		yield* runtimeSave.discard;
	}).pipe(Effect.provide(Layer.merge(core, save)));
});
it.effect("coalesces committed snapshots and ignores failed mutations", () => {
	const saves: StateSchema.Type[] = [];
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
			id: "runtime:save:first",
			itemUid: "water",
			location: {
				scope: "board" as const,
				space: 0,
				position: {
					x: 0,
					y: 0,
				},
			},
		});
		yield* spawnItemFx({
			id: "runtime:save:second",
			itemUid: "water",
			location: {
				scope: "board" as const,
				space: 0,
				position: {
					x: 1,
					y: 0,
				},
			},
		});

		yield* TestClock.adjust(15);
		expect(saves).toHaveLength(1);
		expect(saves[0]?.items).toHaveLength(2);
		for (const item of saves[0]?.items ?? []) {
			expect(item).not.toHaveProperty("revision");
		}

		const failure = yield* removeRuntimeItemForTestFx({
			itemId: first.id,
			revision: "revision:stale",
		}).pipe(Effect.flip);
		expect(failure).toBeDefined();
		yield* runtimeSave.flush;
		expect(saves).toHaveLength(1);
		yield* runtimeSave.discard;
	}).pipe(Effect.provide(Layer.merge(core, save)));
});
it.effect("does not let event-only traffic wake or postpone runtime autosave", () => {
	const savedItemCounts: number[] = [];
	const core = GameRuntimeLayerFx({
		config: prepareGameConfigFn(createJobTestConfig()),
	});
	const save = RuntimeSaveLayerFx({
		intervalMs: 40,
		saveFx: (state) =>
			Effect.sync(() => {
				savedItemCounts.push(state.items.length);
			}),
	}).pipe(Layer.provide(core));

	return Effect.gen(function* () {
		const runtimeSave = yield* RuntimeSaveFx;
		yield* TestClock.adjust(40);
		expect(savedItemCounts).toEqual([
			0,
		]);

		yield* spawnItemFx({
			id: "runtime:save:event-isolation",
			itemUid: "water",
			location: {
				scope: "board" as const,
				space: 0,
				position: {
					x: 0,
					y: 0,
				},
			},
		});

		yield* TestClock.adjust(15);
		yield* emitCompletedEventFx("job:save:event:0");
		yield* TestClock.adjust(15);
		yield* emitCompletedEventFx("job:save:event:1");
		yield* TestClock.adjust(9);
		yield* emitCompletedEventFx("job:save:event:2");
		expect(savedItemCounts).toEqual([
			0,
		]);

		yield* TestClock.adjust(1);
		expect(savedItemCounts).toEqual([
			0,
			1,
		]);

		yield* emitCompletedEventFx("job:save:event:after-save");
		yield* TestClock.adjust(60);
		expect(savedItemCounts).toEqual([
			0,
			1,
		]);
		yield* runtimeSave.discard;
	}).pipe(Effect.provide(Layer.merge(core, save)));
});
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
		tickIntervalMs: 60_000,
		save: {
			intervalMs: 0,
			writeFx: (state) =>
				Effect.promise(async () => {
					if (state.items.length === 1) {
						markFirstSaveStarted?.();
						await firstSaveGate;
					}
					savedItemCounts.push(state.items.length);
				}),
		},
	});

	try {
		await session.runFn(
			spawnItemFx({
				id: "runtime:save:race:first",
				itemUid: "water",
				location: {
					scope: "board" as const,
					space: 0,
					position: {
						x: 0,
						y: 0,
					},
				},
			}),
		);
		await firstSaveStarted;
		await session.runFn(
			spawnItemFx({
				id: "runtime:save:race:second",
				itemUid: "water",
				location: {
					scope: "board" as const,
					space: 0,
					position: {
						x: 1,
						y: 0,
					},
				},
			}),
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
	const saves: StateSchema.Type[] = [];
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
		tickIntervalMs: 60_000,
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
	const command = session
		.runFn(
			Deferred.succeed(commandStarted, undefined).pipe(
				Effect.andThen(Deferred.await(releaseCommand)),
				Effect.andThen(
					spawnItemFx({
						id: "runtime:save:command-during-flush",
						itemUid: "water",
						location: {
							scope: "board" as const,
							space: 0,
							position: {
								x: 0,
								y: 0,
							},
						},
					}),
				),
			),
		)
		.then(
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
	expect(saves[0]?.items).toHaveLength(0);
});
it("flushes the latest committed runtime when the session is disposed", async () => {
	const saves: StateSchema.Type[] = [];
	const session = await createTestGameSession({
		config: prepareGameConfigFn(createJobTestConfig()),
		tickIntervalMs: 60_000,
		save: {
			intervalMs: 60_000,
			writeFx: (state) =>
				Effect.sync(() => {
					saves.push(state);
				}),
		},
	});

	await session.runFn(
		spawnItemFx({
			id: "runtime:save:dispose",
			itemUid: "water",
			location: {
				scope: "board" as const,
				space: 0,
				position: {
					x: 0,
					y: 0,
				},
			},
		}),
	);
	await Effect.runPromise(session.disposeFx);

	expect(saves).toHaveLength(1);
	expect(saves[0]?.items).toHaveLength(1);
});
