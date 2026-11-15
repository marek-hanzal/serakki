import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { Deferred, Effect } from "effect";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";

describe("createGameSessionFx / planner disposal", () => {
	it("disposes an in-flight planner without committing runtime or events", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			startPaused: true,
		});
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
		const planningEntered = await Effect.runPromise(Deferred.make<void>());
		const planningGate = await Effect.runPromise(Deferred.make<void>());
		const before = session.getTransitionSnapshotFn();
		const observedSequences: number[] = [];
		const unsubscribe = session.subscribeTransitionsFn(({ sequence }) => {
			observedSequences.push(sequence);
		});
		const pending = Effect.runPromise(
			session.runFx(
				modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const jobId = yield* (yield* RuntimeIdAllocatorFx).issue;
						yield* Deferred.succeed(planningEntered, undefined);
						yield* Deferred.await(planningGate);
						return [
							undefined,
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

		try {
			await Effect.runPromise(Deferred.await(planningEntered));
			const disposing = Effect.runPromise(session.disposeFx);

			await expect(pending).rejects.toBeDefined();
			await disposing;
			expect(observedSequences).toEqual([
				before.sequence,
			]);
			expect(session.getTransitionSnapshotFn()).toBe(before);
		} finally {
			unsubscribe();
			await Effect.runPromise(session.disposeFx);
		}
	});
});
