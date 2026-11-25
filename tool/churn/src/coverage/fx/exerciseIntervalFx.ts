import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

type Checkpoint = CheckpointSchema.Type;
type State = Checkpoint["state"];
type Item = State["items"][number];

/** Rollback restores both due turns. A successful bake makes the old owner and neighbor ineligible. */
export const exerciseIntervalFx = (session: Session) =>
	Effect.sync(() => {
		let probe:
			| {
					board: State["spaces"][number];
					witness: Item;
					kiln: Item;
					fuel: Item;
					crate: Item;
					blockedCursor?: number;
					settlement?: {
						kilnId: number;
						output: Item[];
					};
			  }
			| undefined;
		return {
			seedFn: (state: State) => {
				assert.equal(probe, undefined);
				const board = state.spaces.find(({ creatingDef }) => creatingDef === Uids.intervalBoard);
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
				const witness = spawnFn(Uids.intervalFuel, 3);
				const kiln = spawnFn(Uids.intervalKiln, 0);
				const fuel = spawnFn(Uids.intervalFuel, 1);
				const crate = spawnFn(Uids.intervalCrate, 2);
				assert.ok(witness.id < kiln.id && kiln.id < fuel.id && fuel.id < crate.id);
				probe = {
					board,
					witness,
					kiln,
					fuel,
					crate,
				};
			},
			verifyFn: ({ identityCursor, state: { items } }: Checkpoint, tick: number) => {
				assert.ok(probe);
				const { board, witness, kiln, fuel, crate, blockedCursor, settlement } = probe;
				const occupants = items.filter(({ location }) => location.space === board.id);
				const liveWitness = occupants.find(({ id }) => id === witness.id);
				assert.ok(liveWitness && liveWitness.itemUid === witness.itemUid);
				assert.deepEqual(liveWitness.location, witness.location);
				assert.deepEqual(liveWitness.schedule, witness.schedule);
				assert.equal(liveWitness.counters?.[Uids.intervalCounter]?.value, tick);
				assert.ok(
					items.every(({ id }) => id !== crate.id),
					"The later crate pulse must clear its cell.",
				);
				if (tick === 1) {
					assert.equal(occupants.length, 3);
					for (const original of [
						kiln,
						fuel,
					]) {
						const restored = occupants.find(({ id }) => id === original.id);
						assert.ok(restored && restored.itemUid === original.itemUid);
						assert.deepEqual(restored.location, original.location);
						assert.deepEqual(restored.schedule, original.schedule);
						assert.equal(restored.counters?.[Uids.intervalCounter]?.value, 1);
						if (original.id === kiln.id) {
							/** The two due turns are consecutive. The transient kiln issues an ID and revision before the restored kiln's tail issues its revision. */
							assert.ok(
								restored.revision - liveWitness.revision >= 3,
								"The refused bake must have created a replacement before rollback.",
							);
						}
					}
					probe.blockedCursor = identityCursor;
					return;
				}
				assert.equal(occupants.length, 4);
				assert.ok(items.every(({ id }) => id !== kiln.id && id !== fuel.id));
				const successor = occupants.find(({ itemUid }) => itemUid === Uids.intervalSpentKiln);
				assert.ok(successor && blockedCursor !== undefined && successor.id > blockedCursor);
				assert.deepEqual(successor.location, kiln.location);
				assert.equal(successor.counters?.[Uids.intervalCounter]?.value, tick === 2 ? 0 : 1);
				assert.deepEqual(successor.schedule, {
					[Uids.intervalSpentPulse]: {
						remainingMs: SimulationStepMs,
					},
					[Uids.intervalSpentLater]: {
						remainingMs: tick === 2 ? 150 : 150 - SimulationStepMs,
					},
				});
				const output = occupants.filter(({ itemUid }) => itemUid === Uids.finished);
				assert.ok(output.every(({ id }) => id > successor.id));
				assert.deepEqual(
					output.map(({ location }) => location.position),
					[
						{
							x: 1,
							y: 0,
						},
						{
							x: 2,
							y: 0,
						},
					],
				);
				if (tick === 2) {
					probe.settlement = {
						kilnId: successor.id,
						output,
					};
					return;
				}
				assert.equal(successor.id, settlement?.kilnId);
				assert.deepEqual(output, settlement?.output);
			},
			clearFn: () => {
				assert.ok(probe);
				session.resetFn(probe.board);
				probe = undefined;
			},
		};
	});
