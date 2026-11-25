import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

type State = CheckpointSchema.Type["state"];
type Item = State["items"][number];
type Job = State["jobs"][number];

const locationFn = (space: number, x: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});

/** The second Order sees the first Order's busy owner and payment within the same attempt. */
export const exerciseOrderFx = (session: Session) =>
	Effect.sync(() => {
		let probe:
			| {
					board: State["spaces"][number];
					dispatcher: Item;
					workshops: [
						Item,
						Item,
					];
					stock: Item;
					dispatch: Job;
					refill?: Item;
			  }
			| undefined;
		return {
			seedFn: (state: State) => {
				assert.equal(probe, undefined);
				const board = state.spaces.find(({ creatingDef }) => creatingDef === Uids.orderBoard);
				assert.ok(board && board.id !== state.currentSpace);
				assert.ok(state.items.every(({ location }) => location.space !== board.id));
				const dispatcher = session.spawnFn(Uids.orderDispatcher, locationFn(board.id, 0));
				const nearest = session.spawnFn(Uids.orderWorkshop, locationFn(board.id, 1));
				const stock = session.spawnFn(Uids.billet, locationFn(board.id, 2));
				const farthest = session.spawnFn(Uids.orderWorkshop, locationFn(board.id, 3));
				const dispatch = session.startJobFn(dispatcher.id, Uids.orderDispatchLine);
				assert.equal(dispatch.durationMs, SimulationStepMs);
				assert.equal(dispatch.remainingMs, dispatch.durationMs);
				probe = {
					board,
					dispatcher,
					workshops: [
						nearest,
						farthest,
					],
					stock,
					dispatch,
				};
				return dispatch;
			},
			verifyFn: ({ items, jobs }: State, tick: number): Job[] => {
				assert.ok(probe);
				const { board, dispatcher, workshops, stock, dispatch, refill } = probe;
				const occupants = items.filter(({ location }) => location.space === board.id);
				assert.equal(occupants.length, tick === 1 ? 4 : 3);
				assert.deepEqual(
					occupants.find(({ id }) => id === dispatcher.id),
					dispatcher,
				);
				for (const workshop of workshops) {
					const live = occupants.find(({ id }) => id === workshop.id);
					assert.ok(live && live.itemUid === workshop.itemUid);
					assert.deepEqual(live.location, workshop.location);
					assert.equal(live.counters?.[Uids.contactCounter]?.value, tick === 3 ? 1 : 0);
				}
				if (tick === 1) {
					assert.deepEqual(
						occupants.find(({ id }) => id === stock.id),
						stock,
						"An exhausted Order must restore the first workshop's exact payment.",
					);
					probe.refill = session.spawnFn(Uids.billet, locationFn(board.id, 4));
					return [
						{
							...dispatch,
							remainingMs: 0,
						},
					];
				}
				assert.ok(refill);
				assert.ok(
					items.every(({ id }) => id !== stock.id && id !== refill.id),
					"Both materials must be paid on the retry.",
				);
				if (tick === 3) return [];
				const [nearest, farthest] = workshops;
				const nearJob = jobs.find(({ ownerItemId }) => ownerItemId === nearest.id);
				const farJob = jobs.find(({ ownerItemId }) => ownerItemId === farthest.id);
				assert.ok(nearJob && farJob && refill.id < nearJob.id && nearJob.id < farJob.id);
				for (const job of [
					nearJob,
					farJob,
				]) {
					assert.equal(job.productionUid, Uids.orderWorkLine);
					assert.equal(job.durationMs, 0);
					assert.equal(job.remainingMs, 0);
				}
				return [
					nearJob,
					farJob,
				];
			},
			clearFn: () => {
				assert.ok(probe);
				session.resetFn(probe.board);
				probe = undefined;
			},
		};
	});
