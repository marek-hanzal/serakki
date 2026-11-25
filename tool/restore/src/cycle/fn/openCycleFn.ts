import assert from "node:assert/strict";
import type { Effect } from "effect";
import { GameClock } from "~/game-time/constant/GameClock";
import { JobSchema } from "~/production-job/schema/JobSchema";
import type { openPairFx } from "../../pair/fx/openPairFx";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { Timing } from "../../world/constant/Timing";
import { Uids } from "../../world/constant/Uids";

type Pair = Effect.Success<ReturnType<typeof openPairFx>>;

/** Resets the fixture between cycles while the reference Session and its identity cursor stay live. */
export const openCycleFn = (pair: Pair, scenario: ScenarioSchema.Type, completedCycles: number) => {
	const { state } = pair.checkpointFn();
	const front = state.spaces.find(({ creatingDef }) => creatingDef === Uids.home);
	const dock = state.spaces.find(({ creatingDef }) => creatingDef === Uids.sink);
	assert.ok(front && dock);
	assert.equal(state.spaces.length, scenario.world.spaces + 1);
	if (completedCycles > 0) {
		for (const { id, creatingDef } of state.spaces)
			pair.commandFn("space.reset", {
				space: id,
				spaceUid: creatingDef,
			});
		pair.commandFn("space.select", {
			space: front.id,
		});
		pair.commandFn("world.setTime", {
			timeOfDayMs: GameClock.DayMs - Timing.blockedTick * GameClock.MsPerStep,
		});
	}
	const { state: fresh } =
		completedCycles === 0
			? {
					state,
				}
			: pair.checkpointFn();
	assert.equal(fresh.jobs.length, 0);
	const dispatcher = fresh.items.find(({ itemUid }) => itemUid === Uids.dispatcher);
	const workers = fresh.items.filter(({ itemUid }) => itemUid === Uids.worker);
	const [firstWorker] = workers;
	assert.ok(dispatcher && firstWorker);
	assert.equal(workers.length, scenario.world.spaces * scenario.world.workersPerSpace);
	const startFn = (ownerItemId: number, productionUid: number) =>
		pair.commandFn("production.start", {
			origin: {
				kind: "tool",
			},
			ownerItemId,
			productionUid,
		});
	const shipment = JobSchema.parse(startFn(dispatcher.id, Uids.ship));
	for (const worker of workers) startFn(worker.id, Uids.work);
	return {
		home: front.id,
		dock: dock.id,
		shipment: shipment.id,
		worker: firstWorker.id,
		workJobs: workers.length,
	};
};
