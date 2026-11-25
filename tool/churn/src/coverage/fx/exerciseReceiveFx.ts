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

/** The first Receive pays with its own incoming courier. A row-first spare lets the retry settle. */
export const exerciseReceiveFx = (session: Session) =>
	Effect.sync(() => {
		let probe:
			| {
					board: State["spaces"][number];
					mover: Item;
					receiver: Item;
					moverJob: Job;
					spareId?: number;
			  }
			| undefined;
		return {
			seedFn: (state: State) => {
				assert.equal(probe, undefined);
				const board = state.spaces.find(({ creatingDef }) => creatingDef === Uids.receiveBoard);
				assert.ok(board && board.id !== state.currentSpace);
				assert.ok(state.items.every(({ location }) => location.space !== board.id));
				const ore = session.spawnFn(Uids.ore, locationFn(board.id, 0));
				const receiver = session.spawnFn(Uids.receiveTarget, locationFn(board.id, 1));
				const mover = session.spawnFn(Uids.receiveMover, locationFn(board.id, 2));
				const moverJob = session.startJobFn(mover.id, Uids.receiveMoveLine);
				assert.equal(moverJob.durationMs, SimulationStepMs);
				assert.equal(moverJob.remainingMs, moverJob.durationMs);
				probe = {
					board,
					mover,
					receiver,
					moverJob,
				};
				return {
					moverJob,
					oreId: ore.id,
				};
			},
			verifyFn: ({ items, jobs }: State, tick: number): Job[] => {
				assert.ok(probe);
				const { board, mover, receiver, moverJob, spareId } = probe;
				const occupants = items.filter(({ location }) => location.space === board.id);
				assert.equal(occupants.length, 2);
				const liveMover = occupants.find(({ id }) => id === mover.id);
				const liveReceiver = occupants.find(({ id }) => id === receiver.id);
				assert.ok(liveMover && liveReceiver);
				if (tick === 1) {
					assert.deepEqual(liveMover, mover, "Rollback must restore the exact consumed courier.");
					assert.deepEqual(liveReceiver, receiver, "Rollback must restore the receiver revision.");
					probe.spareId = session.spawnFn(Uids.receiveMover, locationFn(board.id, 0)).id;
					return [
						{
							...moverJob,
							remainingMs: 0,
						},
					];
				}
				assert.ok(
					spareId && items.every(({ id }) => id !== spareId),
					"The retry pays with the spare.",
				);
				assert.equal(liveMover.itemUid, mover.itemUid);
				assert.equal(liveReceiver.itemUid, receiver.itemUid);
				assert.deepEqual(liveMover.location, mover.location);
				assert.deepEqual(liveReceiver.location, receiver.location);
				assert.ok(liveReceiver.revision > receiver.revision);
				assert.equal(liveMover.counters?.[Uids.receiveCounter]?.value, 1);
				assert.equal(liveReceiver.counters?.[Uids.receiveCounter]?.value, tick === 3 ? 1 : 0);
				if (tick === 3) return [];
				const work = jobs.find(({ ownerItemId }) => ownerItemId === receiver.id);
				assert.ok(work && work.id > spareId);
				assert.equal(work.productionUid, Uids.receiveWorkLine);
				assert.equal(work.durationMs, SimulationStepMs);
				assert.equal(work.remainingMs, work.durationMs);
				return [
					work,
				];
			},
			clearFn: () => {
				assert.ok(probe);
				session.resetFn(probe.board);
				probe = undefined;
			},
		};
	});
