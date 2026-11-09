import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { Deferred, Effect } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";

import { emitCompletedEventFx } from "./createGameSession.test/fixture";

describe("createGameSessionFx / unsubscribe and async delivery", () => {
	it("stops subscriptions synchronously before later commits", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		const initialSequence = session.getTransitionSnapshotFn().sequence;
		const observedSequences: number[] = [];
		const unsubscribe = session.subscribeTransitionsFn(({ sequence }) => {
			observedSequences.push(sequence);
		});
		const healthyDelivered = Effect.runSync(Deferred.make<void>());
		const unsubscribeHealthy = session.subscribeTransitionsFn(({ sequence }) => {
			if (sequence > initialSequence)
				Effect.runSync(Deferred.succeed(healthyDelivered, undefined));
		});

		try {
			unsubscribe();
			await Effect.runPromise(session.runFx(emitCompletedEventFx("job:after-unsubscribe")));
			await Effect.runPromise(Deferred.await(healthyDelivered));
			expect(observedSequences).toEqual([
				initialSequence,
			]);
		} finally {
			unsubscribeHealthy();
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("does not let pending async listeners block the remaining delivery", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		let releasePending: (() => void) | undefined;
		const pending = new Promise<void>((resolve) => {
			releasePending = resolve;
		});
		const initialSequence = session.getTransitionSnapshotFn().sequence;
		const pendingEntered = Effect.runSync(Deferred.make<void>());
		const healthyDelivered = Effect.runSync(Deferred.make<void>());
		const unsubscribePending = session.subscribeTransitionsFn(async ({ sequence }) => {
			if (sequence <= initialSequence) return;
			Effect.runSync(Deferred.succeed(pendingEntered, undefined));
			await pending;
		});
		const unsubscribeHealthy = session.subscribeTransitionsFn(({ sequence }) => {
			if (sequence > initialSequence)
				Effect.runSync(Deferred.succeed(healthyDelivered, undefined));
		});

		try {
			const item = await Effect.runPromise(
				session.runFx(
					spawnItemFx({
						id: "runtime:water:pending-listener",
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

			expect(
				session.getSnapshotFn().items.some((candidate) => candidate.id === item.id),
			).toBe(true);
			await Effect.runPromise(Deferred.await(pendingEntered));
			await Effect.runPromise(Deferred.await(healthyDelivered));
		} finally {
			releasePending?.();
			unsubscribePending();
			unsubscribeHealthy();
			await Effect.runPromise(session.disposeFx);
		}
	});
});
