import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { describe, expect, it } from "@effect/vitest";
import { Clock, Deferred, Effect, Exit, Scheduler } from "effect";
import { TestClock } from "effect/testing";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { spawnCheatItemFx } from "~/game-cheat/fx/spawnCheatItemFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import {
	createTickFailureTestConfig,
	TickFailureTestUids,
} from "~test/game-tick/support/createTickFailureTestConfig";

const savedCheckpoint = CheckpointSchema.parse({
	sequence: 0,
	identityCursor: 3,
	random: [
		1,
		2,
		3,
		4,
	],
	state: {
		cheats: {
			everEnabled: true,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: 1,
		spaces: [
			{
				id: 1,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
		],
		items: [
			{
				id: 2,
				revision: 3,
				itemUid: U.forge,
				location: {
					space: 1,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		],
		jobs: [],
	},
});

describe("Game session host capabilities", () => {
	it.effect(
		"retains host identity and scheduler through hydration and later production commands",
		() =>
			Effect.gen(function* () {
				let sequence = 0;
				const identityFx = Effect.sync(() => `host-${++sequence}`);
				const clock = yield* Clock.Clock;
				const scheduler = new Scheduler.MixedScheduler();
				const tickClockFx = Effect.succeed(0);
				const session = yield* createGameSessionFx({
					cheatsEnabledFx: Effect.succeed(true),
					config: prepareGameConfigFn(createTickFailureTestConfig()),
					checkpoint: savedCheckpoint,
					startPaused: true,
				}).pipe(
					Effect.provideService(Scheduler.Scheduler, scheduler),
					Effect.provideService(RuntimeIdentityFx, identityFx),
					Effect.provideService(TickClockFx, tickClockFx),
				);
				yield* Effect.gen(function* () {
					expect(yield* session.runFx(Scheduler.Scheduler)).toBe(scheduler);
					expect(session.getSnapshotFn().items[0]).toMatchObject({
						id: 2,
						revision: 3,
					});
					const selectedTickClock = session.readFn(TickClockFx);
					if (Exit.isFailure(selectedTickClock)) throw new Error("Tick clock is missing");
					expect(selectedTickClock.value).toBe(tickClockFx);
					const selectedClock = session.readFn(Clock.Clock);
					const selectedIdentity = session.readFn(RuntimeIdentityFx);
					expect(Exit.isSuccess(selectedClock)).toBe(true);
					expect(Exit.isSuccess(selectedIdentity)).toBe(true);
					if (Exit.isSuccess(selectedClock)) expect(selectedClock.value).toBe(clock);
					if (Exit.isSuccess(selectedIdentity))
						expect(selectedIdentity.value).toBe(identityFx);
					yield* session.runFx(
						spawnCheatItemFx({
							itemUid: U.water,
						}),
					);
					expect(
						session.getSnapshotFn().items.find((item) => item.item.uid === U.water),
					).toMatchObject({
						id: 4,
						revision: 5,
					});
					const request = yield* session.runFx(
						startLineFx({
							ownerItemId: 2,
							productionUid: U.line,
						}),
					);
					expect(request.id).toBe(6);
					expect((yield* session.readCheckpointFx).identityCursor).toBe(6);
					expect(sequence).toBe(0);
				}).pipe(Effect.ensuring(session.disposeWithoutSaveFx.pipe(Effect.orDie)));
			}),
	);

	it.effect("drives the child Tick and autosave with host time and stops both at disposal", () =>
		Effect.gen(function* () {
			const saves: CheckpointSchema.Type[] = [];
			const running = yield* Deferred.make<void>();
			const completed = yield* Deferred.make<void>();
			const savedOutput = yield* Deferred.make<void>();
			const session = yield* createGameSessionFx({
				config: prepareGameConfigFn(createTickFailureTestConfig()),
				checkpoint: savedCheckpoint,
				save: {
					intervalMs: 100,
					writeFx: (checkpoint) =>
						Effect.gen(function* () {
							saves.push(checkpoint);
							if (
								checkpoint.state.items.some(
									(item) => item.itemUid === TickFailureTestUids.completionOutput,
								)
							)
								yield* Deferred.succeed(savedOutput, undefined);
						}),
				},
			});
			const unsubscribeFn = session.subscribeTransitionsFn(({ runtime }) => {
				if (runtime.jobs.length === 1) Effect.runSync(Deferred.succeed(running, undefined));
				if (
					runtime.items.some(
						(item) => item.item.uid === TickFailureTestUids.completionOutput,
					)
				)
					Effect.runSync(Deferred.succeed(completed, undefined));
			});
			yield* Effect.gen(function* () {
				yield* session.runFx(
					startLineFx({
						ownerItemId: 2,
						productionUid: U.line,
					}),
				);
				yield* TestClock.adjust(100);
				yield* Deferred.await(running);
				expect(session.getSnapshotFn().jobs).toHaveLength(1);
				yield* TestClock.adjust(200);
				yield* Deferred.await(completed);
				yield* TestClock.adjust(100);
				yield* Deferred.await(savedOutput);
				expect(session.getSnapshotFn().jobs).toHaveLength(0);
				expect(
					session
						.getSnapshotFn()
						.items.some(
							(item) => item.item.uid === TickFailureTestUids.completionOutput,
						),
				).toBe(true);
				expect(
					saves.some((checkpoint) =>
						checkpoint.state.items.some(
							(item) => item.itemUid === TickFailureTestUids.completionOutput,
						),
					),
				).toBe(true);
				yield* session.runFx(
					startLineFx({
						ownerItemId: 2,
						productionUid: U.line,
					}),
				);
				yield* session.disposeWithoutSaveFx;
				const transition = session.getTransitionSnapshotFn();
				const writes = saves.length;
				yield* TestClock.adjust(1_000);
				expect(session.getTransitionSnapshotFn()).toBe(transition);
				expect(saves).toHaveLength(writes);
			}).pipe(
				Effect.ensuring(
					Effect.sync(unsubscribeFn).pipe(
						Effect.andThen(session.disposeWithoutSaveFx),
						Effect.orDie,
					),
				),
			);
		}),
	);
});
