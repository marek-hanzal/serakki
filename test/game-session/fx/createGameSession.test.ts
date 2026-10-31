import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "@effect/vitest";
import { createJobTestConfig } from "~test/line-execution/support/jobTestConfig";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { Deferred, Effect } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { TestClock } from "effect/testing";

import { emitCompletedEventFx } from "./createGameSession.test/fixture";

describe("createGameSessionFx / fail-stop", () => {
	it("freezes the session when a runtime listener throws", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		let runtimeNotifications = 0;
		let markRuntimeDelivered: (() => void) | undefined;
		const runtimeDelivered = new Promise<void>((resolve) => {
			markRuntimeDelivered = resolve;
		});
		let markFatalDelivered: (() => void) | undefined;
		const fatalDelivered = new Promise<void>((resolve) => {
			markFatalDelivered = resolve;
		});
		const unsubscribeThrowingRuntime = session.subscribeFn(() => {
			throw new Error("runtime listener exploded");
		});
		const unsubscribeHealthyRuntime = session.subscribeFn(() => {
			runtimeNotifications += 1;
			markRuntimeDelivered?.();
		});
		const unsubscribeFatal = session.subscribeFatalErrorFn(() => {
			markFatalDelivered?.();
		});

		try {
			await session.runFn(
				spawnItemFx({
					id: "runtime:water:listener",
					itemUid: "water",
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
				}),
			);
			await Promise.all([
				fatalDelivered,
				runtimeDelivered,
			]);

			expect(runtimeNotifications).toBe(1);
			expect(session.getFatalErrorFn()?.source).toBe("subscription");
			await expect(
				session.runFn(emitCompletedEventFx("job:listener:rejected")),
			).rejects.toMatchObject({
				_tag: "GameSessionNotRunningError",
				state: "frozen",
			});
		} finally {
			unsubscribeThrowingRuntime();
			unsubscribeHealthyRuntime();
			unsubscribeFatal();
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("freezes the session when an event listener rejects", async () => {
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
		const unsubscribe = session.subscribeEventsFn(async () => {
			throw new Error("async event listener exploded");
		});

		try {
			await session.runFn(emitCompletedEventFx("job:listener:rejected"));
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
							scope: "board",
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
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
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
