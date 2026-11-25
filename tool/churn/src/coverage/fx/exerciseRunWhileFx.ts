import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

type State = CheckpointSchema.Type["state"];
type Item = State["items"][number];

/** Each Tick samples the tool before either Move Job can change the worker's reach. */
export const exerciseRunWhileFx = (session: Session) =>
	Effect.sync(() => {
		let probe:
			| {
					board: State["spaces"][number];
					worker: Item;
					tool: Item;
					target: Item;
					paid: State["jobs"][number];
			  }
			| undefined;
		return {
			seedFn: (state: State) => {
				assert.equal(probe, undefined);
				const board = state.spaces.find(({ creatingDef }) => creatingDef === Uids.outbox);
				assert.ok(board && board.id !== state.currentSpace);
				const spawnFn = (itemUid: number, x: number) =>
					session.spawnFn(itemUid, {
						space: board.id,
						position: {
							x,
							y: 0,
						},
					});
				const worker = spawnFn(Uids.runWhileWorker, 1);
				const tool = spawnFn(Uids.runWhileTool, 2);
				const target = spawnFn(Uids.target, 4);
				const ore = spawnFn(Uids.ore, 5);
				// The older Move Job is already busy and runs before a later ready Job.
				const leaving = session.startJobFn(tool.id, Uids.runWhileGo);
				const paid = session.startJobFn(worker.id, Uids.runWhileWork);
				assert.ok(leaving.id < paid.id);
				assert.equal(paid.durationMs, 2 * SimulationStepMs);
				assert.equal(paid.remainingMs, paid.durationMs);
				probe = {
					board,
					worker,
					tool,
					target,
					paid,
				};
				return {
					leaving,
					paid,
					oreId: ore.id,
				};
			},
			verifyFn: ({ items }: State, tick: number) => {
				assert.ok(probe);
				const { board, worker, tool, target, paid } = probe;
				const occupants = items.filter(({ location }) => location.space === board.id);
				assert.equal(
					occupants.length,
					3,
					"Only the original participants survive the payment and Moves.",
				);
				const liveWorker = occupants.find(({ id }) => id === worker.id);
				const liveTool = occupants.find(({ id }) => id === tool.id);
				const liveTarget = occupants.find(({ id }) => id === target.id);
				assert.ok(liveWorker && liveTool && liveTarget);
				assert.deepEqual(liveWorker.location, worker.location);
				assert.deepEqual(liveTarget.location, target.location);
				assert.deepEqual(liveTool.location.position, {
					x: tick === 1 ? 3 : 2,
					y: 0,
				});
				const complete = tick === 3;
				assert.equal(liveWorker.counters?.[Uids.contactCounter]?.value, complete ? 1 : 0);
				if (tick === 1) session.startJobFn(tool.id, Uids.runWhileReturn);
				return complete
					? []
					: [
							{
								...paid,
								remainingMs: SimulationStepMs,
							},
						];
			},
			clearFn: () => {
				assert.ok(probe);
				session.resetFn(probe.board);
				probe = undefined;
			},
		};
	});
