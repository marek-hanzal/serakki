import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { groupItemsFn } from "../../board/fn/groupItemsFn";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

type State = CheckpointSchema.Type["state"];
type Output = {
	ore: number;
	billet: number;
	shipment: number;
	finished: number;
};

/** Draws a schedule word per cycle without using the game's random stream. */
const scheduleWordFn = (seed: number, cycle: number) => {
	const state = (seed + Math.imul(cycle + 1, 0x6d2b79f5)) >>> 0;
	let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
	mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
	return (mixed ^ (mixed >>> 14)) >>> 0;
};

/** Opens paid Forge Jobs, then feeds some of their real output into paid Refine Jobs. */
export const produceFx = (session: Session, scenario: ScenarioSchema.Type) =>
	Effect.sync(() => {
		const { billetsPerJob, shipmentsPerJob, cancelEvery } = scenario.production;
		const { scheduleSeed } = scenario;
		const producers = scenario.world.producersPerInventory;
		const expected = new Map<number, Output>();
		const refiners: {
			ownerId: number;
			space: number;
		}[] = [];
		const verifyFn = (state: State) => {
			assert.equal(state.jobs.length, 0, "The output Jobs must settle in one Tick.");
			assert.equal(
				state.spaces.length,
				expected.size,
				"Production cannot change the Inventory tree.",
			);
			const bins = groupItemsFn(state.items);
			for (const { id } of state.spaces) {
				const occupants = bins.get(id) ?? [];
				assert.deepEqual(
					{
						ore: occupants.filter(({ itemUid }) => itemUid === Uids.ore).length,
						billet: occupants.filter(({ itemUid }) => itemUid === Uids.billet).length,
						shipment: occupants.filter(({ itemUid }) => itemUid === Uids.shipment).length,
						finished: occupants.filter(({ itemUid }) => itemUid === Uids.finished).length,
					},
					expected.get(id),
					`Wrong inputs or outputs on Space ${id}.`,
				);
			}
		};
		return {
			forgeFn: (state: State) => {
				expected.clear();
				refiners.length = 0;
				for (const { id } of state.spaces)
					expected.set(id, {
						ore: 0,
						billet: 0,
						shipment: 0,
						finished: 0,
					});
				const byId = new Map(
					state.items.map((item) => [
						item.id,
						item,
					]),
				);
				const bins = groupItemsFn(state.items);
				let jobs = 0;
				let cancellations = 0;
				for (const { id, ownerId } of state.spaces) {
					if (ownerId === 0) continue;
					const owner = byId.get(ownerId);
					assert.ok(owner);
					const local = expected.get(id);
					const parent = expected.get(owner.location.space);
					assert.ok(local && parent);
					const occupants = bins.get(id) ?? [];
					const factories = occupants.filter(({ itemUid }) => itemUid === Uids.producer);
					assert.equal(factories.length, producers);
					assert.equal(
						occupants.filter(({ itemUid }) => itemUid === Uids.ore).length,
						2 * producers,
					);
					local.ore = producers;
					for (const [index, factory] of factories.entries()) {
						const job = session.startJobFn(factory.id, Uids.forge);
						jobs++;
						if ((index + 1) % cancelEvery === 0) {
							session.cancelFn(job);
							cancellations++;
							continue;
						}
						local.billet += billetsPerJob;
						parent.shipment += shipmentsPerJob;
						refiners.push({
							ownerId: factory.id,
							space: id,
						});
					}
				}
				return {
					jobs,
					cancellations,
				};
			},
			refineFn: (state: State, cycle: number, moveFn: () => void) => {
				verifyFn(state);
				const word = scheduleSeed === undefined ? 0 : scheduleWordFn(scheduleSeed, cycle);
				const jobsBeforeMoves = Math.floor((word / 2 ** 32) * (refiners.length + 1));
				for (const [index, { ownerId, space }] of refiners.entries()) {
					if (index === jobsBeforeMoves) moveFn();
					session.startJobFn(ownerId, Uids.refine);
					const local = expected.get(space);
					assert.ok(local);
					local.billet--;
					local.finished++;
				}
				if (jobsBeforeMoves === refiners.length) moveFn();
				return {
					jobs: refiners.length,
					forgeOutputs: refiners.length * (billetsPerJob + shipmentsPerJob),
					jobsBeforeMoves,
					materialRaceFirst: (word & 1) === 0 ? ("start-first" as const) : ("move-first" as const),
				};
			},
			verifyRefinedFn: (state: State) => {
				verifyFn(state);
				return refiners.length;
			},
		};
	});
