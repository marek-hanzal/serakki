import { startFx } from "~/game-start/fx/startFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";
import {
	createJobTestConfig,
	prepareJobLineFx,
	JobTestUids as U,
} from "~test/production-job/support/jobTestConfig";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { Deferred, Effect } from "effect";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

import { emitCompletedEventFx } from "./createGameSession.test/fixture";

describe("createGameSessionFx / callback ordering", () => {
	it("delivers the canonical runtime and events together for a combined commit", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			startPaused: true,
		});
		await Effect.runPromise(session.runFx(startFx()));
		const owner = await Effect.runPromise(
			session.runFx(
				spawnItemFx({
					itemUid: U.forge,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				}),
			),
		);
		const before = session.getTransitionSnapshotFn();
		const delivered = Effect.runSync(
			Deferred.make<{
				transition: CommittedTransitionSchema.Type;
				snapshot: CommittedTransitionSchema.Type["runtime"];
			}>(),
		);
		const unsubscribe = session.subscribeTransitionsFn((transition) => {
			if (transition.sequence <= before.sequence) return;
			Effect.runSync(
				Deferred.succeed(delivered, {
					transition,
					snapshot: session.getSnapshotFn(),
				}),
			);
		});

		try {
			const jobId = await Effect.runPromise(
				session.runFx(
					modifyRuntimeFx((runtime) =>
						Effect.gen(function* () {
							const jobId = yield* (yield* RuntimeIdAllocatorFx).issue;
							return [
								jobId,
								{
									...runtime,
								},
								[
									{
										type: GameEventEnumSchema.enum.JobCompleted,
										space: owner.location.space,
										itemUid: owner.item.uid,
										jobId,
										ownerItemId: owner.id,
										productionUid: U.line,
									},
								],
							] as const;
						}),
					),
				),
			);
			const committed = session.getTransitionSnapshotFn();
			const { transition, snapshot } = await Effect.runPromise(Deferred.await(delivered));
			expect(committed.runtime).not.toBe(before.runtime);
			expect(transition).toBe(committed);
			expect(snapshot).toBe(committed.runtime);
			expect(transition.events).toEqual([
				expect.objectContaining({
					type: GameEventEnumSchema.enum.JobCompleted,
					jobId,
				}),
			]);
		} finally {
			unsubscribe();
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("replays the exact current commit to a listener registered during delivery", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			startPaused: true,
		});
		await Effect.runPromise(session.runFx(startFx()));
		const owner = await Effect.runPromise(
			session.runFx(
				spawnItemFx({
					itemUid: U.forge,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				}),
			),
		);
		const before = session.getTransitionSnapshotFn();
		const nestedTransitions: CommittedTransitionSchema.Type[] = [];
		const nestedSubscribed = Effect.runSync(Deferred.make<void>());
		const nextDelivered = Effect.runSync(Deferred.make<void>());
		let nestedUnsubscribe: (() => void) | undefined;
		const unsubscribe = session.subscribeTransitionsFn((transition) => {
			if (transition.sequence <= before.sequence || nestedUnsubscribe !== undefined) return;
			nestedUnsubscribe = session.subscribeTransitionsFn((nested) => {
				nestedTransitions.push(nested);
				if (nested.sequence > transition.sequence)
					Effect.runSync(Deferred.succeed(nextDelivered, undefined));
			});
			Effect.runSync(Deferred.succeed(nestedSubscribed, undefined));
		});

		try {
			await Effect.runPromise(session.runFx(emitCompletedEventFx(owner.id)));
			await Effect.runPromise(Deferred.await(nestedSubscribed));
			const current = session.getTransitionSnapshotFn();
			expect(nestedTransitions).toHaveLength(1);
			expect(nestedTransitions[0]).toBe(current);

			await Effect.runPromise(session.runFx(emitCompletedEventFx(owner.id)));
			await Effect.runPromise(Deferred.await(nextDelivered));
			expect(nestedTransitions).toHaveLength(2);
			expect(nestedTransitions[1]).toBe(session.getTransitionSnapshotFn());
		} finally {
			nestedUnsubscribe?.();
			unsubscribe();
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("publishes ordered job events through the committed transition stream", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			startPaused: true,
		});
		await Effect.runPromise(session.runFx(startFx()));
		const batches: Array<ReadonlyArray<string>> = [];
		let publishBatches: ((batches: ReadonlyArray<ReadonlyArray<string>>) => void) | undefined;
		const batchesDelivered = new Promise<ReadonlyArray<ReadonlyArray<string>>>((resolve) => {
			publishBatches = resolve;
		});
		const unsubscribe = session.subscribeTransitionsFn(({ events }) => {
			const jobEvents = events.flatMap((event) =>
				event.type === GameEventEnumSchema.enum.JobStarted ||
				event.type === GameEventEnumSchema.enum.JobCompleted
					? [
							event.type,
						]
					: [],
			);
			if (jobEvents.length > 0) {
				batches.push(jobEvents);
				if (batches.length === 2)
					publishBatches?.(
						batches.map((events) => [
							...events,
						]),
					);
			}
		});

		try {
			const owner = await Effect.runPromise(session.runFx(prepareJobLineFx()));
			await Effect.runPromise(
				session.runFx(
					startLineFx({
						ownerItemId: owner.id,
						productionUid: U.line,
					}),
				),
			);
			await Effect.runPromise(
				session.runFx(
					advanceRuntimeElapsedFx({
						elapsedMs: 1_000,
					}),
				),
			);
			await Effect.runPromise(
				session.runFx(
					advanceRuntimeElapsedFx({
						elapsedMs: 1_000,
					}),
				),
			);
			expect(session.getSnapshotFn().jobs).toHaveLength(0);

			expect(await batchesDelivered).toEqual([
				[
					"job:started",
				],
				[
					"job:completed",
				],
			]);
		} finally {
			unsubscribe();
			await Effect.runPromise(session.disposeFx);
		}
	});
});
