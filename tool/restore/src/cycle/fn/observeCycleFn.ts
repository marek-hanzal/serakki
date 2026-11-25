import assert from "node:assert/strict";
import type { Effect } from "effect";
import { GameClock } from "~/game-time/constant/GameClock";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { openPairFx } from "../../pair/fx/openPairFx";
import { Timing } from "../../world/constant/Timing";
import { Uids } from "../../world/constant/Uids";
import type { openCycleFn } from "./openCycleFn";

type Pair = Effect.Success<ReturnType<typeof openPairFx>>;
type Cycle = ReturnType<typeof openCycleFn>;

/** Checks the blocked Job on the exact midnight boundary before freeing its one-cell destination. */
export const unblockFn = (pair: Pair, { home, dock, shipment, worker, workJobs }: Cycle) => {
	const checkpoint = pair.checkpointFn();
	const { state } = checkpoint;
	assert.equal(state.timeOfDayMs, 0);
	assert.equal(state.currentSpace, home);
	assert.equal(state.jobs.length, workJobs + 1);
	assert.equal(state.jobs.find(({ id }) => id === shipment)?.remainingMs, 0);
	const timer = state.items.find(({ id }) => id === worker);
	assert.equal(timer?.schedule?.[Uids.pulse]?.remainingMs, SimulationStepMs);
	assert.equal(timer?.counters?.[Uids.workCounter]?.value, 0);
	const atmosphere = state.atmosphereBySpace?.[home];
	const transition = atmosphere?.transition;
	assert.equal(atmosphere?.atmosphereUid, Uids.dusk);
	assert.ok(transition && transition.elapsedMs > 0 && transition.elapsedMs < transition.durationMs);
	const plug = state.items.find(({ location }) => location.space === dock);
	assert.ok(plug && plug.itemUid === Uids.plug);
	pair.boardFn(home);
	pair.boardFn(dock);
	pair.commandFn("space.select", {
		space: dock,
	});
	pair.commandFn("item.remove", {
		origin: {
			kind: "tool",
		},
		item: {
			itemId: plug.id,
			revision: plug.revision,
		},
	});
	pair.commandFn("space.select", {
		space: home,
	});
	return {
		cursor: checkpoint.identityCursor,
		random: checkpoint.random,
		sequence: checkpoint.sequence,
		elapsedMs: transition.elapsedMs,
	};
};

/** The first Tick after unblocking must retry shipment, draw the pulse and continue the same front. */
export const retryFn = (
	pair: Pair,
	{ home, dock, shipment, worker, workJobs }: Cycle,
	blocked: ReturnType<typeof unblockFn>,
) => {
	const { state, random, sequence } = pair.checkpointFn();
	assert.equal(state.jobs.length, workJobs);
	assert.ok(state.jobs.every(({ id }) => id !== shipment));
	const parcel = state.items.find(({ location }) => location.space === dock);
	assert.ok(parcel && parcel.itemUid === Uids.parcel && parcel.id > blocked.cursor);
	const timer = state.items.find(({ id }) => id === worker);
	const value = timer?.counters?.[Uids.workCounter]?.value;
	assert.ok(value === 1 || value === -1, "The restored timer must actually fire on the next Tick.");
	assert.equal(timer?.schedule?.[Uids.pulse]?.remainingMs, Timing.pulseTicks * SimulationStepMs);
	assert.notDeepEqual(random, blocked.random);
	assert.equal(
		state.atmosphereBySpace?.[home]?.transition?.elapsedMs,
		blocked.elapsedMs + GameClock.MsPerStep,
	);
	pair.boardFn(home);
	pair.boardFn(dock);
	return {
		jobId: shipment,
		blockedSequence: blocked.sequence,
		retrySequence: sequence,
		parcelId: parcel.id,
		pulseValue: value,
		atmosphereElapsedMs: blocked.elapsedMs,
	};
};

/** Long Jobs settle and the target Atmosphere survives after its transition expires. */
export const settleFn = (pair: Pair, { home, dock, worker }: Cycle, ticks: number) => {
	const { state } = pair.checkpointFn();
	assert.equal(state.jobs.length, 0);
	assert.deepEqual(state.atmosphereBySpace?.[home], {
		atmosphereUid: Uids.dusk,
	});
	const value = state.items.find(({ id }) => id === worker)?.counters?.[Uids.workCounter]?.value;
	const pulses = Math.floor(ticks / Timing.pulseTicks);
	assert.ok(
		value !== undefined && Math.abs(value - 10) <= pulses,
		"The long Job must pay its Counter on completion.",
	);
	pair.boardFn(home);
	pair.boardFn(dock);
};
