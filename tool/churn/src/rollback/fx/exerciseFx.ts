// long-file: 279 lines; arming, rollback and retry compare the same transaction checkpoints.
import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { ClockProbe } from "../../coverage/constant/ClockProbe";
import { CounterRangeProbe } from "../../coverage/constant/CounterRangeProbe";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { holderIntervalMsFn } from "../../world/fn/holderIntervalMsFn";
import { creditItemsFn } from "../fn/creditItemsFn";
import { planFn } from "../fn/planFn";
import { rollCargoFn } from "../fn/rollCargoFn";
import { freeSinkFx } from "./freeSinkFx";
import { inventoryQueriesFx } from "./inventoryQueriesFx";

type Checkpoint = CheckpointSchema.Type;
type Job = Checkpoint["state"]["jobs"][number];
const populationItemFn = ({ itemUid }: Checkpoint["state"]["items"][number]) =>
	itemUid === Uids.populationMarker || itemUid === Uids.populationCompanion;
const creditFn = (job: Job): Job => ({
	...job,
	remainingMs: Math.max(0, job.remainingMs - SimulationStepMs),
});

/** A full sink refuses the last Outcome after live Boards and an Inventory chain have been dismantled. */
export const exerciseFx = (session: Session, scenario: ScenarioSchema.Type) =>
	Effect.gen(function* () {
		const queries = yield* inventoryQueriesFx(session);
		const intervalMs = holderIntervalMsFn(scenario.world.inventoryDepth);
		let plan: ReturnType<typeof planFn> | undefined;
		let armed: Checkpoint | undefined;
		let blocked: Checkpoint | undefined;
		let retryId = 0;
		let dueJobId = 0;
		let oldPlugId = 0;
		let coverageBoard = 0;
		return {
			prepareFn: (state: Checkpoint["state"]) => {
				plan = planFn(state, scenario);
				return plan.viewed;
			},
			armFn: ({ state }: Checkpoint) => {
				assert.ok(plan);
				assert.equal(state.jobs.length, 0);
				const { viewed, rootItemId, reachBoard } = plan;
				session.selectFn(viewed);
				session.setTimeFn(ClockProbe.armingMs);
				// Older Job IDs complete first. The later shipment becomes ready on the retry Tick.
				const retry = session.startJobFn(rootItemId, Uids.blocked);
				retryId = retry.id;
				const board = state.spaces.find(({ creatingDef }) => creatingDef === Uids.coverageBoard);
				assert.ok(board);
				coverageBoard = board.id;
				const probe = session.spawnFn(Uids.coverageProbe, {
					space: board.id,
					position: {
						x: 0,
						y: 0,
					},
				});
				const observing = session.startJobFn(probe.id, Uids.coverageJob);
				const jobs = [
					retry,
					observing,
				];
				const sentinel = state.items.find(
					({ itemUid, location }) => itemUid === Uids.producer && location.space === viewed,
				);
				assert.ok(sentinel);
				for (const item of state.items) {
					if (item.itemUid !== Uids.producer) continue;
					const due = item.id === sentinel.id;
					const job = session.startJobFn(item.id, due ? Uids.due : Uids.hold);
					if (due) dueJobId = job.id;
					jobs.push(job);
				}
				assert.ok(dueJobId > retryId);
				armed = session.observeFn();
				blocked = undefined;
				assert.equal(armed.state.currentSpace, viewed);
				assert.equal(armed.state.timeOfDayMs, ClockProbe.armingMs);
				assert.deepEqual(armed.state.jobs, jobs);
				const probeItemFn = (item: Checkpoint["state"]["items"][number]) =>
					populationItemFn(item) || item.location.space === reachBoard;
				const verifiedProbes = state.items.filter(probeItemFn);
				assert.equal(verifiedProbes.length, 9);
				assert.deepEqual(
					armed.state.items.filter(probeItemFn),
					verifiedProbes,
					"Recycling and arming must preserve the verified population and reach layouts.",
				);
				const seededProbe = armed.state.items.find(({ id }) => id === probe.id);
				assert.ok(seededProbe && seededProbe.itemUid === Uids.coverageProbe);
				assert.deepEqual(seededProbe.location, probe.location);
				assert.equal(seededProbe.counters?.[Uids.coverageGate]?.value, CounterRangeProbe.initial);
				for (const { counterUid } of ClockProbe.windows)
					assert.equal(seededProbe.counters?.[counterUid]?.value, 0);
				assert.equal(seededProbe.schedule?.[Uids.coverageInterval]?.remainingMs, SimulationStepMs);
				assert.ok(
					armed.state.items.every(({ itemUid }) => itemUid !== Uids.ore),
					"The armed Jobs must pay the second Ore.",
				);
				const outbox = armed.state.spaces.find(({ creatingDef }) => creatingDef === Uids.outbox);
				assert.ok(
					outbox && armed.state.items.every(({ location }) => location.space !== outbox.id),
					"The later ready Job must have room to ship if its owner survives.",
				);
				return {
					checkpoint: armed,
					jobs: jobs.length,
					inputs: jobs.length - 2,
				};
			},
			unblockFx: () =>
				Effect.gen(function* () {
					assert.ok(armed && plan);
					const { boards, warehouses } = plan;
					blocked = session.observeFn(false);
					assert.equal(blocked.state.timeOfDayMs, ClockProbe.lateMs);
					assert.deepEqual(
						blocked.random,
						rollCargoFn(armed.random).random,
						"The accepted Tick must keep exactly one weighted draw from the refused completion.",
					);
					assert.deepEqual(
						blocked.state.spaces,
						armed.state.spaces,
						"Rollback must restore every Inventory.",
					);
					const revisions = creditItemsFn(armed.state.items, blocked.state.items, {
						intervalMs,
						coverageBoard,
						phase: "rollback",
					});
					const restoredBoardHolders = armed.state.items.filter(
						({ itemUid, location }) => itemUid === Uids.holder && warehouses.has(location.space),
					);
					assert.equal(
						restoredBoardHolders.length,
						warehouses.size * scenario.world.rootsPerGlobal,
					);
					assert.ok(
						restoredBoardHolders.every(
							({ schedule }) => schedule?.[Uids.holderInterval]?.remainingMs === SimulationStepMs,
						),
					);
					// Each provisional Marker issues a fresh ID and revision outside undo.
					assert.ok(
						blocked.identityCursor >= armed.identityCursor + revisions + 2 * boards.size,
						"The refused attempt must actually populate the temporary Boards before placement fails.",
					);
					assert.deepEqual(
						blocked.state.jobs,
						armed.state.jobs.map(creditFn),
						"Restore paid Jobs and keep the refused Job ready at zero.",
					);
					assert.equal(blocked.state.currentSpace, armed.state.currentSpace);
					assert.equal(blocked.state.previousSpace, armed.state.previousSpace);
					assert.equal(armed.state.currentPlaylistUid, Uids.workshopPlaylist);
					assert.equal(blocked.state.currentPlaylistUid, armed.state.currentPlaylistUid);
					queries.inspectFn(blocked.state, plan.rootItemId, plan.rootInventorySpaces);
					assert.equal(blocked.state.jobs.find(({ id }) => id === retryId)?.remainingMs, 0);
					assert.equal(
						blocked.state.jobs.find(({ id }) => id === dueJobId)?.remainingMs,
						SimulationStepMs,
					);
					const { plugId, probes } = yield* freeSinkFx(
						session,
						blocked.state,
						warehouses,
						scenario.world,
					);
					oldPlugId = plugId;
					return {
						checkpoint: blocked,
						restoredBoards: boards.size,
						boardPulses: restoredBoardHolders.length,
						probes,
					};
				}),
			verifyRetryFn: () => {
				assert.ok(armed && blocked && plan);
				const { rootItemId, retiredSpaces, boards } = plan;
				const settled = session.observeFn(true);
				assert.equal(settled.state.timeOfDayMs, 0);
				assert.equal(settled.state.currentPlaylistUid, Uids.shipmentPlaylist);
				const choice = rollCargoFn(blocked.random);
				assert.deepEqual(
					settled.random,
					choice.random,
					"The retry must spend exactly one fresh draw.",
				);
				const sink = settled.state.spaces.find(({ creatingDef }) => creatingDef === Uids.sink);
				assert.ok(sink);
				const cargo = settled.state.items.find(({ location }) => location.space === sink.id);
				assert.ok(cargo && cargo.id > blocked.identityCursor);
				assert.equal(
					cargo.itemUid,
					choice.itemUid,
					"The retry must ship the Item chosen by its fresh draw.",
				);
				const retired = (item: Checkpoint["state"]["items"][number]) =>
					item.id === rootItemId ||
					retiredSpaces.has(item.location.space) ||
					boards.has(item.location.space);
				const retiredIds = new Set(blocked.state.items.filter(retired).map(({ id }) => id));
				assert.deepEqual(
					settled.state.spaces,
					blocked.state.spaces
						.filter(({ id }) => !retiredSpaces.has(id))
						.map((space) =>
							boards.has(space.id)
								? {
										...space,
										activeDef: Uids.compactBoard,
									}
								: space,
						),
				);
				creditItemsFn(
					blocked.state.items.filter((item) => !retired(item) && item.id !== oldPlugId),
					settled.state.items.filter(
						({ id, itemUid }) => id !== cargo.id && itemUid !== Uids.resetMarker,
					),
					{
						intervalMs,
						coverageBoard,
						phase: "retry",
					},
				);
				const markers = settled.state.items.filter(({ itemUid }) => itemUid === Uids.resetMarker);
				assert.equal(markers.length, boards.size);
				assert.deepEqual(new Set(markers.map(({ location }) => location.space)), boards);
				for (const {
					id,
					location: { position },
				} of markers) {
					assert.ok(id > blocked.identityCursor);
					assert.deepEqual(position, {
						x: 0,
						y: 0,
					});
				}
				const expectedJobs = blocked.state.jobs
					.filter(({ ownerItemId, id }) => !retiredIds.has(ownerItemId) && id !== retryId)
					.map(creditFn);
				assert.deepEqual(settled.state.jobs, expectedJobs);
				queries.retiredFn(blocked.state.currentSpace);
				const home = settled.state.spaces.find(
					({ creatingDef }) => creatingDef === Uids.firstGlobal,
				);
				assert.ok(home);
				assert.equal(settled.state.currentSpace, home.id);
				const discarded = blocked.state.jobs.length - expectedJobs.length - 1;
				const witness = {
					rootItemId,
					retryJobId: retryId,
					laterReadyJobId: dueJobId,
					restoredInventories: retiredSpaces.size,
					restoredBoards: boards.size,
					blockedSequence: blocked.sequence,
					retrySequence: settled.sequence,
					expectedBlockedItemUid: rollCargoFn(armed.random).itemUid,
					outputItemUid: cargo.itemUid,
					outputItemId: cargo.id,
				};
				armed = undefined;
				blocked = undefined;
				plan = undefined;
				return {
					checkpoint: settled,
					discarded,
					witness,
				};
			},
		};
	});
