import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { exerciseActionFx } from "./exerciseActionFx";
import { exerciseDropFx } from "./exerciseDropFx";
import { exerciseWorkshopViewFx } from "./exerciseWorkshopViewFx";
import { workshopQueriesFx } from "./workshopQueriesFx";

type State = CheckpointSchema.Type["state"];
type Item = State["items"][number];
type Job = State["jobs"][number];

/** A held paid Job waits on its identity; its discarded pulse is never replayed after Swap. */
export const exerciseHoldFx = (session: Session) =>
	Effect.gen(function* () {
		const projection = yield* exerciseWorkshopViewFx(session);
		const queries = yield* workshopQueriesFx(session);
		const action = yield* exerciseActionFx(session);
		const exerciseDropFn = yield* exerciseDropFx(session);
		let probe:
			| {
					board: State["spaces"][number];
					home: number;
					source: Item;
					target: Item;
					job: Job;
					gesture: number;
					otherBoardItem: number;
			  }
			| undefined;
		return {
			seedFn: (state: State) => {
				assert.equal(probe, undefined);
				const board = state.spaces.find(({ creatingDef }) => creatingDef === Uids.holdBoard);
				assert.ok(board && board.id !== state.currentSpace);
				assert.ok(state.items.every(({ location }) => location.space !== board.id));
				const spawnFn = (itemUid: number, x: number) =>
					session.spawnFn(itemUid, {
						space: board.id,
						position: {
							x,
							y: 0,
						},
					});
				const source = spawnFn(Uids.heldWorkshop, 0);
				const target = spawnFn(Uids.heldWorkshop, 1);
				const plug = state.items.find(({ itemUid }) => itemUid === Uids.plug);
				assert.ok(plug && plug.location.space !== board.id);
				session.selectFn(board.id);
				action.openFn(source);
				const { board: withoutOre } = session.view.readFn().view;
				assert.ok(withoutOre && withoutOre.space === board.id);
				const ore = spawnFn(Uids.ore, 2);
				const previousBoard = projection.watchFn(source);
				const job = session.player.startJobFn(source, Uids.holdWork);
				assert.equal(job.ownerItemId, source.id);
				assert.equal(job.productionUid, Uids.holdWork);
				assert.equal(job.durationMs, SimulationStepMs);
				assert.equal(job.remainingMs, job.durationMs);
				projection.paidFn({
					item: source,
					job,
					ore,
					previousBoard,
					withoutOre,
				});
				const gesture = session.player.holdFn(source);
				probe = {
					board,
					home: state.currentSpace,
					source,
					target,
					job,
					gesture,
					otherBoardItem: plug.id,
				};
				return {
					job,
					oreId: ore.id,
				};
			},
			verifyFn: (state: State, tick: number): Job[] => {
				assert.ok(probe);
				const { board, source, target, job, gesture } = probe;
				const finishedAction = tick === 3 ? action.finishedFn(state) : undefined;
				const occupants = state.items.filter(
					({ id, location }) => location.space === board.id && id !== finishedAction?.id,
				);
				assert.equal(occupants.length, 2);
				const liveSource = occupants.find(({ id }) => id === source.id);
				const liveTarget = occupants.find(({ id }) => id === target.id);
				assert.ok(
					liveSource &&
						liveTarget &&
						liveSource.itemUid === source.itemUid &&
						liveTarget.itemUid === target.itemUid,
				);
				assert.equal(liveSource.itemHoldId, undefined, "A live hold must stay out of saves.");
				assert.equal(liveTarget.itemHoldId, undefined);
				const swapped = tick === 3;
				const waiting = {
					...job,
					remainingMs: 0,
				};
				assert.deepEqual(liveSource.location, swapped ? target.location : source.location);
				assert.deepEqual(liveTarget.location, swapped ? source.location : target.location);
				const remainder = 50 * tick;
				assert.deepEqual(liveSource.schedule, {
					[Uids.holdPulse]: {
						remainingMs: remainder,
					},
				});
				assert.deepEqual(liveTarget.schedule, liveSource.schedule);
				assert.equal(liveSource.counters?.[Uids.holdWorkCounter]?.value, swapped ? 1 : 0);
				assert.equal(liveSource.counters?.[Uids.holdPulseCounter]?.value, swapped ? 1 : 0);
				assert.equal(liveTarget.counters?.[Uids.holdWorkCounter]?.value, 0);
				assert.equal(liveTarget.counters?.[Uids.holdPulseCounter]?.value, tick - 1);
				// Inventory-opening Outcomes may navigate during the Tick. Mount the workshop for the gesture.
				if (tick < 3 && state.currentSpace !== board.id) session.selectFn(board.id);
				if (tick === 1) {
					projection.waitingFn(liveSource, waiting, true);
					queries.heldFn(liveSource, waiting);
					session.player.cancelFn(gesture);
					probe.gesture = session.player.holdFn(liveSource);
					session.player.cancelFn(gesture);
				}
				if (tick === 2) {
					const result = session.player.swapFn(gesture, liveSource, liveTarget);
					const { state: settled } = session.observeFn();
					assert.equal(settled.currentSpace, board.id);
					assert.deepEqual(settled.jobs, state.jobs, "Swap preserves the exact waiting Job.");
					const movedSource = {
						...liveSource,
						location: result.source.location,
						revision: result.source.revision,
					};
					const movedTarget = {
						...liveTarget,
						location: result.target.location,
						revision: result.target.revision,
					};
					assert.deepEqual(
						settled.items.filter(({ location }) => location.space === board.id),
						[
							movedSource,
							movedTarget,
						],
					);
					projection.waitingFn(movedSource, waiting, false);
					queries.swappedFn(movedSource, movedTarget, waiting);
					action.startFn(liveSource);
				}
				return swapped
					? []
					: [
							waiting,
						];
			},
			clearFn: (state: State) => {
				assert.ok(probe);
				const { board, home, source, target, job, otherBoardItem } = probe;
				// Deeper worlds can run more opening Ticks before removal than the Swap needs.
				const settled = state.items.find(({ id }) => id === source.id);
				assert.ok(settled);
				assert.deepEqual(settled.location, target.location);
				session.selectFn(board.id);
				const publication = session.view.readFn();
				assert.equal(publication.view.board?.space, board.id);
				session.view.consumeFn(publication);
				action.clearFn(state);
				projection.cancelFn(settled, job.id);
				session.selectFn(home);
				session.resetFn(board);
				const removedAtSequence = session.view.contextFn().readSequence;
				const replacement = session.spawnFn(settled.itemUid, settled.location);
				assert.ok(replacement.id > settled.id && replacement.revision > settled.revision);
				projection.retiredFn(settled, removedAtSequence);
				queries.reusedFn(replacement, {
					sourceId: settled.id,
					targetId: target.id,
					otherBoardItem,
				});
				session.selectFn(board.id);
				session.removeFn(replacement);
				exerciseDropFn(board.id);
				session.selectFn(home);
				probe = undefined;
			},
		};
	});
