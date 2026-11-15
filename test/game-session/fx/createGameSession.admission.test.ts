import { startFx } from "~/game-start/fx/startFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { Deferred, Effect } from "effect";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";

import { waitFor } from "./createGameSession.test/fixture";

describe("createGameSessionFx / synchronous admission", () => {
	it("closes a subscription when disposal starts reentrantly during its replay", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			startPaused: true,
		});
		await Effect.runPromise(session.runFx(startFx()));
		let replayedTransitions = 0;
		let disposing: Promise<void> | undefined;
		const unsubscribe = session.subscribeTransitionsFn(() => {
			replayedTransitions += 1;
			disposing ??= Effect.runPromise(session.disposeFx);
		});

		try {
			expect(replayedTransitions).toBe(1);
			expect(disposing).toBeDefined();
			await disposing;
			expect(() => unsubscribe()).not.toThrow();
			expect(replayedTransitions).toBe(1);
			expect(session.getFatalErrorFn()).toBeNull();
		} finally {
			unsubscribe();
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("replays the committed state while a mutation plans and then delivers its commit", async () => {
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
		const planningEntered = Effect.runSync(Deferred.make<void>());
		const planningGate = Effect.runSync(Deferred.make<void>());
		const delivered = Effect.runSync(Deferred.make<void>());
		const transitions: CommittedTransitionSchema.Type[] = [];
		let unsubscribe: (() => void) | undefined;

		const pending = Effect.runPromise(
			session.runFx(
				modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const jobId = yield* (yield* RuntimeIdAllocatorFx).issue;
						yield* Deferred.succeed(planningEntered, undefined);
						yield* Deferred.await(planningGate);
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

		try {
			await Effect.runPromise(Deferred.await(planningEntered));

			unsubscribe = session.subscribeTransitionsFn((transition) => {
				transitions.push(transition);
				if (transition.sequence > before.sequence)
					Effect.runSync(Deferred.succeed(delivered, undefined));
			});
			expect(transitions).toHaveLength(1);
			expect(transitions[0]).toBe(before);

			await Effect.runPromise(Deferred.succeed(planningGate, undefined));
			const jobId = await pending;
			await Effect.runPromise(Deferred.await(delivered));
			const committed = session.getTransitionSnapshotFn();
			expect(transitions).toHaveLength(2);
			expect(transitions[1]).toBe(committed);
			expect(committed.runtime).not.toBe(before.runtime);
			expect(committed.events).toEqual([
				expect.objectContaining({
					type: GameEventEnumSchema.enum.JobCompleted,
					jobId,
				}),
			]);
		} finally {
			unsubscribe?.();
			await Effect.runPromise(Deferred.succeed(planningGate, undefined));
			await pending.catch(() => undefined);
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("exposes a committed command runtime synchronously when run resolves", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			startPaused: true,
		});
		await Effect.runPromise(session.runFx(startFx()));
		const initial = session.getTransitionSnapshotFn();
		let observed: CommittedTransitionSchema.Type | undefined;
		const unsubscribe = session.subscribeTransitionsFn((transition) => {
			if (transition.sequence > initial.sequence) observed = transition;
		});

		try {
			const item = await Effect.runPromise(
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

			const committed = session.getSnapshotFn();
			expect(committed).not.toBe(initial.runtime);
			expect(committed.items.some((candidate) => candidate.id === item.id)).toBe(true);
			expect(committed.items).toHaveLength(1);
			await waitFor(() => observed !== undefined);
			expect(observed).toBe(session.getTransitionSnapshotFn());
		} finally {
			unsubscribe();
			await Effect.runPromise(session.disposeFx);
		}
	});
});
