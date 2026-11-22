import { Skb3 } from "~/engine-worker/constant/Skb3";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	CounterCompletionTestUids as C,
	createCounterCompletionConfigFn,
} from "./completionCounterCost.test/fixture";

it.effect(
	"checks start-only Counter availability and debits exactly once with successful completion after blocked retries",
	() =>
		Effect.gen(function* () {
			const authored = createCounterCompletionConfigFn();
			const home = authored.spaces.find(({ uid }) => uid === U.home);
			if (home === undefined) throw new Error("Counter completion fixture lost its home.");
			home.board = [
				{
					itemUid: U.forge,
					x: 0,
					y: 0,
				},
				{
					itemUid: U.tool,
					x: 1,
					y: 0,
				},
				{
					itemUid: U.tool,
					x: 2,
					y: 0,
				},
			];
			const engine = yield* createStartedEngineFixtureFx({
				config: prepareGameConfigFn(authored),
			});
			const initial = engine.readCheckpointFn();
			const owner = initial.state.items.find(({ itemUid }) => itemUid === U.forge);
			const blocker = initial.state.items.find(({ location }) => location.position.x === 1);
			if (owner === undefined || blocker === undefined)
				throw new Error("Counter completion fixture lost its owners.");
			const startFn = () => engine.startLineFn(owner.id, C.work);
			const admission = startFn();
			expect(admission.outcome.kind).toBe("ok");
			expect(admission.events).not.toContainEqual(
				expect.objectContaining({
					type: "counter:changed",
				}),
			);
			const started = engine.readCheckpointFn();
			expect(started.state.jobs).toHaveLength(1);
			expect(started.state.jobs[0]?.remainingMs).toBe(200);
			expect(
				started.state.items.find(({ id }) => id === owner.id)?.counters?.[C.energy]?.value,
			).toBe(1);
			engine.resultFn(engine.advanceFn());
			const credited = engine.readCheckpointFn();
			expect(credited.state.jobs[0]?.remainingMs).toBe(100);
			engine.resultFn(engine.advanceFn());
			const blocked = engine.readCheckpointFn();
			/*
			 * The Counter debit issues a revision before placement refuses.
			 * The issued identity survives rollback of the debit.
			 */
			expect(blocked.identityCursor).toBe(credited.identityCursor + 1);
			expect(
				engine.binding.decodeFn(
					engine.engine.query(
						engine.binding.encodeFn({
							op: Skb3.Query["studio.productionStatus"],
							payload: {
								ownerItemId: owner.id,
							},
						}),
					),
				),
			).toMatchObject({
				value: {
					jobs: [
						{
							remainingMs: 0,
							status: "awaiting-outcome",
							canContinue: true,
						},
					],
				},
			});

			expect(blocked.state.jobs[0]).toMatchObject({
				id: started.state.jobs[0]?.id,
				remainingMs: 0,
			});
			expect(
				blocked.state.items.find(({ id }) => id === owner.id)?.counters?.[C.energy]?.value,
			).toBe(1);
			const retries = engine.advanceFn(3);
			expect(retries.outcome.kind).toBe("ok");
			expect(retries.events).not.toContainEqual(
				expect.objectContaining({
					type: "counter:changed",
				}),
			);
			const retried = engine.readCheckpointFn();
			expect(retried.state.jobs).toEqual(blocked.state.jobs);
			expect(retried.state.items).toEqual(blocked.state.items);
			expect(retried.identityCursor).toBe(blocked.identityCursor + 3);
			engine.resultFn(engine.removeFn(blocker.id));
			const completion = engine.advanceFn();
			engine.resultFn(completion);
			expect(completion.events).toContainEqual(
				expect.objectContaining({
					type: "job:completed",
					jobId: started.state.jobs[0]?.id,
				}),
			);
			const completed = engine.readCheckpointFn();
			expect(completed.state.jobs).toHaveLength(0);
			expect(completed.state.items.filter(({ itemUid }) => itemUid === U.tool)).toHaveLength(
				2,
			);
			expect(
				completed.state.items.find(({ id }) => id === owner.id)?.counters?.[C.energy]
					?.value,
			).toBe(0);
			expect(startFn().outcome).toMatchObject({
				kind: "error",
				error: expect.arrayContaining([
					EngineErrorCode.LineRunUnavailableError,
				]),
			});
		}),
);
