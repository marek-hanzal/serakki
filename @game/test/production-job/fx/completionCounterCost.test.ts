import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	CounterCompletionTestUids as C,
	createCounterCompletionConfigFn,
} from "./completionCounterCost.test/fixture";

it("checks start-only Counter availability and debits exactly once with successful completion after blocked retries", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const authored = createCounterCompletionConfigFn();
				const home = authored.spaces.find(({ uid }) => uid === U.home);
				if (home === undefined)
					throw new Error("Counter completion fixture lost its home.");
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
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(authored),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const owner = initial.state.items.find(({ itemUid }) => itemUid === U.forge);
				const blocker = initial.state.items.find(
					({ location }) => location.position.x === 1,
				);
				if (owner === undefined || blocker === undefined)
					throw new Error("Counter completion fixture lost its owners.");
				const start = {
					op: "production.start" as const,
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: owner.id,
						productionUid: C.work,
					},
				};
				const admission = engine.commandFn(start);
				expect(admission.outcome.kind).toBe("ok");
				expect(admission.events).not.toContainEqual(
					expect.objectContaining({
						type: "counter:changed",
					}),
				);
				const started = engine.readCheckpointFn();
				expect(started.state.jobs).toHaveLength(1);
				expect(started.state.jobs[0]?.remainingMs).toBe(100);
				expect(
					started.state.items.find(({ id }) => id === owner.id)?.counters?.[C.energy]
						?.value,
				).toBe(1);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const blocked = engine.readCheckpointFn();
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

				expect(blocked.state.jobs[0]?.remainingMs).toBe(0);
				expect(
					blocked.state.items.find(({ id }) => id === owner.id)?.counters?.[C.energy]
						?.value,
				).toBe(1);
				const retries = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 3,
					},
				});
				expect(retries.outcome.kind).toBe("ok");
				expect(retries.events).not.toContainEqual(
					expect.objectContaining({
						type: "counter:changed",
					}),
				);
				const retried = engine.readCheckpointFn();
				expect(retried.state.jobs).toEqual(blocked.state.jobs);
				expect(retried.state.items).toEqual(blocked.state.items);
				expect(
					engine.commandFn({
						op: "cheat.removeItem",
						payload: {
							origin: {
								kind: "tool",
							},
							item: {
								itemId: blocker.id,
								revision: blocker.revision,
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const completed = engine.readCheckpointFn();
				expect(completed.state.jobs).toHaveLength(0);
				expect(
					completed.state.items.filter(({ itemUid }) => itemUid === U.tool),
				).toHaveLength(2);
				expect(
					completed.state.items.find(({ id }) => id === owner.id)?.counters?.[C.energy]
						?.value,
				).toBe(0);
				expect(engine.commandFn(start).outcome).toMatchObject({
					kind: "error",
					error: expect.arrayContaining([
						EngineErrorCode.LineRunUnavailableError,
					]),
				});
			}),
		),
	);
});
