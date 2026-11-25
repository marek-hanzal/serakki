import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { ClockProbe } from "../constant/ClockProbe";

type State = CheckpointSchema.Type["state"];
type Board = State["spaces"][number];

/** One off-screen lane isolates the contact from the Inventory lanes that move on separate Ticks. */
export const exerciseContactFx = (session: Session) =>
	Effect.sync(() => {
		let pending:
			| {
					board: Board;
					walkerId: number;
					targetId: number;
			  }
			| undefined;
		let verifiedBoard: Board | undefined;
		return {
			seedFn: (state: State) => {
				assert.ok(pending === undefined && verifiedBoard === undefined);
				const board = state.spaces.find(({ creatingDef }) => creatingDef === Uids.coverageBoard);
				assert.ok(board && board.id !== state.currentSpace);
				assert.ok(state.items.every(({ location }) => location.space !== board.id));
				assert.equal(state.atmosphereBySpace?.[board.id], undefined);
				session.setTimeFn(ClockProbe.contactStartMs);
				const walker = session.spawnFn(Uids.contactWalker, {
					space: board.id,
					position: {
						x: 1,
						y: 0,
					},
				});
				const target = session.spawnFn(Uids.contactTarget, {
					space: board.id,
					position: {
						x: 3,
						y: 0,
					},
				});
				assert.equal(walker.counters?.[Uids.contactCounter]?.value, -2);
				assert.equal(target.counters?.[Uids.contactCounter]?.value, 2);
				pending = {
					board,
					walkerId: walker.id,
					targetId: target.id,
				};
			},
			verifyFn: ({ items, timeOfDayMs, atmosphereBySpace }: State) => {
				assert.ok(pending);
				const { board, walkerId, targetId } = pending;
				const { id: space } = board;
				const occupants = items.filter(({ location }) => location.space === space);
				const merged = occupants.find(({ itemUid }) => itemUid === Uids.merged);
				const billet = occupants.find(({ itemUid }) => itemUid === Uids.billet);
				assert.ok(
					merged,
					"Apply must merge using the original Board's Pattern and population, the original clock, and the contact Counters and Atmosphere.",
				);
				assert.ok(
					billet && occupants.length === 2,
					"The preceding plan must drop one Billet exactly once.",
				);
				assert.deepEqual(billet.location.position, {
					x: 1,
					y: 0,
				});
				assert.ok(merged.id > targetId && merged.id > walkerId);
				assert.deepEqual(merged.location, {
					space,
					position: {
						x: 3,
						y: 0,
					},
				});
				assert.ok(items.every(({ id }) => id !== walkerId && id !== targetId));
				assert.equal(timeOfDayMs, ClockProbe.lateMs);
				assert.deepEqual(atmosphereBySpace, {
					[space]: {
						atmosphereUid: Uids.clockAtmosphere,
					},
				});
				pending = undefined;
				verifiedBoard = board;
			},
			clearFn: () => {
				assert.ok(verifiedBoard);
				session.resetFn(verifiedBoard);
				verifiedBoard = undefined;
			},
		};
	});
