import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { Deferred, Effect } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";

import { emitCompletedEventFx } from "./createGameSession.test/fixture";

describe("createGameSessionFx / subscription visibility", () => {
	it("does not replay transitions committed before event subscription", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		const jobIds: string[] = [];
		const afterSubscribeDelivered = Effect.runSync(Deferred.make<void>());

		try {
			await Effect.runPromise(
				session.runFx(emitCompletedEventFx("job:event:before-subscribe")),
			);
			const unsubscribe = session.subscribeEventsFn((batch) => {
				jobIds.push(
					...batch.events.flatMap((event) =>
						"jobId" in event
							? [
									event.jobId,
								]
							: [],
					),
				);
				if (jobIds.includes("job:event:after-subscribe")) {
					Effect.runSync(Deferred.succeed(afterSubscribeDelivered, undefined));
				}
			});

			try {
				expect(jobIds).toEqual([]);

				await Effect.runPromise(
					session.runFx(emitCompletedEventFx("job:event:after-subscribe")),
				);
				await Effect.runPromise(Deferred.await(afterSubscribeDelivered));
				expect(jobIds).toEqual([
					"job:event:after-subscribe",
				]);
			} finally {
				unsubscribe();
			}
		} finally {
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("does not invalidate runtime subscribers for commits completed before registration", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		let notifications = 0;
		let markAfterSubscribeDelivered: (() => void) | undefined;
		const afterSubscribeDelivered = new Promise<void>((resolve) => {
			markAfterSubscribeDelivered = resolve;
		});

		try {
			await Effect.runPromise(
				session.runFx(
					spawnItemFx({
						id: "runtime:before-subscribe",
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
			const unsubscribe = session.subscribeFn(() => {
				notifications += 1;
				if (
					session
						.getSnapshotFn()
						.items.some((item) => item.id === "runtime:after-subscribe")
				) {
					markAfterSubscribeDelivered?.();
				}
			});

			try {
				expect(notifications).toBe(0);

				await Effect.runPromise(
					session.runFx(
						spawnItemFx({
							id: "runtime:after-subscribe",
							itemUid: "water",
							location: {
								space: readSpaceInstanceIdFn({
									spaceUid: "home",
								}),
								position: {
									x: 1,
									y: 0,
								},
							},
						}),
					),
				);
				await afterSubscribeDelivered;
				expect(notifications).toBe(1);
			} finally {
				unsubscribe();
			}
		} finally {
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("does not notify runtime subscribers for event-only transitions", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		let runtimeNotifications = 0;
		let eventNotifications = 0;
		let markEventDelivered: (() => void) | undefined;
		const eventDelivered = new Promise<void>((resolve) => {
			markEventDelivered = resolve;
		});
		const unsubscribeRuntime = session.subscribeFn(() => {
			runtimeNotifications += 1;
		});
		const unsubscribeEvents = session.subscribeEventsFn(() => {
			eventNotifications += 1;
			markEventDelivered?.();
		});

		try {
			const before = session.getSnapshotFn();
			await Effect.runPromise(session.runFx(emitCompletedEventFx("job:event-only")));
			expect(session.getSnapshotFn()).toBe(before);
			await eventDelivered;
			expect(eventNotifications).toBe(1);
			expect(runtimeNotifications).toBe(0);
		} finally {
			unsubscribeRuntime();
			unsubscribeEvents();
			await Effect.runPromise(session.disposeFx);
		}
	});
});
