import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { describe, expect, it } from "@effect/vitest";
import { Clock, Deferred, Effect, Exit, Scheduler } from "effect";
import { TestClock } from "effect/testing";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { spawnCheatItemFx } from "~/game-cheat/fx/spawnCheatItemFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";

const savedState = StateSchema.parse({
	cheats: {
		enabled: true,
		everEnabled: true,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	},
	items: [
		{
			id: "saved-forge",
			itemUid: "forge",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		},
	],
	jobs: [],
	jobQueue: [],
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
					config: prepareGameConfigFn(createTickFailureTestConfig()),
					state: savedState,
					startPaused: true,
				}).pipe(
					Effect.provideService(Scheduler.Scheduler, scheduler),
					Effect.provideService(RuntimeIdentityFx, identityFx),
					Effect.provideService(TickClockFx, tickClockFx),
				);
				yield* Effect.gen(function* () {
					expect(yield* session.runFx(Scheduler.Scheduler)).toBe(scheduler);
					expect(session.getSnapshotFn().items[0]).toMatchObject({
						id: "saved-forge",
						revision: "revision:host-1",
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
							itemUid: "water",
						}),
					);
					expect(
						session.getSnapshotFn().items.find((item) => item.item.uid === "water"),
					).toMatchObject({
						id: "runtime:item:host-2",
						revision: "revision:host-3",
					});
					const request = yield* session.runFx(
						enqueueLineFx({
							ownerItemId: "saved-forge",
							executionUid: readItemLineUseUidFn({
								type: "production",
								uid: "line:forge:run",
							}),
						}),
					);
					expect(request.id).toBe("job:host-4");
				}).pipe(Effect.ensuring(session.disposeWithoutSaveFx.pipe(Effect.orDie)));
			}),
	);

	it.effect("drives the child Tick and autosave with host time and stops both at disposal", () =>
		Effect.gen(function* () {
			const saves: StateSchema.Type[] = [];
			const running = yield* Deferred.make<void>();
			const completed = yield* Deferred.make<void>();
			const savedOutput = yield* Deferred.make<void>();
			const session = yield* createGameSessionFx({
				config: prepareGameConfigFn(createTickFailureTestConfig()),
				state: savedState,
				save: {
					intervalMs: 100,
					writeFx: (state) =>
						Effect.gen(function* () {
							saves.push(state);
							if (state.items.some((item) => item.itemUid === "completionOutput"))
								yield* Deferred.succeed(savedOutput, undefined);
						}),
				},
			});
			const unsubscribeFn = session.subscribeFn(() => {
				const runtime = session.getSnapshotFn();
				if (runtime.jobs.length === 1) Effect.runSync(Deferred.succeed(running, undefined));
				if (runtime.items.some((item) => item.item.uid === "completionOutput"))
					Effect.runSync(Deferred.succeed(completed, undefined));
			});
			yield* Effect.gen(function* () {
				yield* session.runFx(
					enqueueLineFx({
						ownerItemId: "saved-forge",
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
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
						.items.some((item) => item.item.uid === "completionOutput"),
				).toBe(true);
				expect(
					saves.some((state) =>
						state.items.some((item) => item.itemUid === "completionOutput"),
					),
				).toBe(true);
				yield* session.runFx(
					enqueueLineFx({
						ownerItemId: "saved-forge",
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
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
