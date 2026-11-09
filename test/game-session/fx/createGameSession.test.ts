import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "@effect/vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { Deferred, Effect } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { TestClock } from "effect/testing";

import { emitCompletedEventFx } from "./createGameSession.test/fixture";

describe("createGameSessionFx / fail-stop", () => {
	it("freezes the session when a transition listener throws", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		const initialSequence = session.getTransitionSnapshotFn().sequence;
		let notifications = 0;
		let markTransitionDelivered: (() => void) | undefined;
		const transitionDelivered = new Promise<void>((resolve) => {
			markTransitionDelivered = resolve;
		});
		let markFatalDelivered: (() => void) | undefined;
		const fatalDelivered = new Promise<void>((resolve) => {
			markFatalDelivered = resolve;
		});
		const unsubscribeThrowing = session.subscribeTransitionsFn((transition) => {
			if (transition.sequence > initialSequence)
				throw new Error("transition listener exploded");
		});
		const unsubscribeHealthy = session.subscribeTransitionsFn((transition) => {
			if (transition.sequence <= initialSequence) return;
			notifications += 1;
			markTransitionDelivered?.();
		});
		const unsubscribeFatal = session.subscribeFatalErrorFn(() => {
			markFatalDelivered?.();
		});

		try {
			await Effect.runPromise(
				session.runFx(
					spawnItemFx({
						id: "runtime:water:listener",
						itemUid: "water",
						location: {
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 0,
								y: 0,
							},
						},
					}),
				),
			);
			await Promise.all([
				fatalDelivered,
				transitionDelivered,
			]);

			expect(notifications).toBe(1);
			expect(session.getFatalErrorFn()?.source).toBe("subscription");
			await expect(
				Effect.runPromise(session.runFx(emitCompletedEventFx("job:listener:rejected"))),
			).rejects.toMatchObject({
				_tag: "GameSessionNotRunningError",
				state: "frozen",
			});
		} finally {
			unsubscribeThrowing();
			unsubscribeHealthy();
			unsubscribeFatal();
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("freezes the session when an async transition listener rejects", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		let markFatalDelivered: (() => void) | undefined;
		const fatalDelivered = new Promise<void>((resolve) => {
			markFatalDelivered = resolve;
		});
		const unsubscribeFatal = session.subscribeFatalErrorFn(() => {
			markFatalDelivered?.();
		});
		const initialSequence = session.getTransitionSnapshotFn().sequence;
		const unsubscribe = session.subscribeTransitionsFn(async (transition) => {
			if (transition.sequence > initialSequence)
				throw new Error("async transition listener exploded");
		});

		try {
			await Effect.runPromise(session.runFx(emitCompletedEventFx("job:listener:rejected")));
			await fatalDelivered;
			expect(session.getFatalErrorFn()?.source).toBe("subscription");
		} finally {
			unsubscribe();
			unsubscribeFatal();
			await Effect.runPromise(session.disposeFx);
		}
	});
	it.effect("freezes the session exactly once when Tick fails", () =>
		Effect.gen(function* () {
			const prepared = prepareGameConfigFn(createTickFailureTestConfig());
			// Deliberate corruption of this test-owned catalog exercises the fatal Tick boundary.
			const catalog = new Map(prepared.itemById);
			const config = {
				...prepared,
				itemById: catalog,
			};
			const session = yield* createGameSessionFx({
				config,
				tickIntervalMs: 100,
			});
			let notifications = 0;
			const fatalDelivered = yield* Deferred.make<void>();
			const unsubscribe = session.subscribeFatalErrorFn(() => {
				notifications += 1;
				Effect.runSync(Deferred.succeed(fatalDelivered, undefined));
			});

			try {
				const owner = yield* session.runFx(
					spawnItemFx({
						id: "runtime:tick-reporter-forge",
						itemUid: "forge",
						location: {
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 0,
								y: 0,
							},
						},
					}),
				);
				yield* session.runFx(
					startLineFx({
						ownerItemId: owner.id,
						productionUid: "line:forge:run",
					}),
				);
				catalog.delete("completionOutput");

				yield* TestClock.adjust(200);
				yield* Deferred.await(fatalDelivered);
				const fatal = session.getFatalErrorFn();
				expect(fatal?.source).toBe("tick");
				session.failStopFn("presentation", new Error("later failure"));
				expect(session.getFatalErrorFn()).toBe(fatal);
				expect(notifications).toBe(1);
				expect(yield* session.runFx(Effect.void).pipe(Effect.flip)).toMatchObject({
					_tag: "GameSessionNotRunningError",
					state: "frozen",
				});
				const transition = session.getTransitionSnapshotFn();
				yield* TestClock.adjust(1_000);
				expect(session.getTransitionSnapshotFn()).toBe(transition);
				expect(notifications).toBe(1);
			} finally {
				unsubscribe();
				yield* session.disposeFx;
			}
		}),
	);
});
