import assert from "node:assert/strict";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { creditPopulationFn } from "../../coverage/fn/creditPopulationFn";
import { creditProbeFn } from "../../coverage/fn/creditProbeFn";
import { creditReachFn } from "../../coverage/fn/creditReachFn";
import { Uids } from "../../world/constant/Uids";

type Item = CheckpointSchema.Type["state"]["items"][number];

/** Checks the exact surviving Item order and every retained timer after one accepted Tick. */
export const creditItemsFn = (
	before: readonly Item[],
	after: readonly Item[],
	{
		intervalMs,
		coverageBoard,
		phase,
	}: {
		intervalMs: number;
		coverageBoard: number;
		phase: "rollback" | "retry";
	},
) => {
	assert.equal(after.length, before.length);
	let revisions = 0;
	const expected = before.map((item, index) => {
		if (item.itemUid === Uids.coverageProbe) {
			const checked = creditProbeFn(item, after[index]);
			revisions += checked.revisions;
			return checked.item;
		}
		if (item.itemUid === Uids.reachProbe) {
			const checked = creditReachFn(item, after[index], "afterMove");
			assert.ok(checked, "The restored Reach probe must pulse.");
			assert.deepEqual(
				after[index],
				checked.item,
				"Rollback must restore the verified reach and pattern Outcomes.",
			);
			revisions += checked.revisions;
			return checked.item;
		}
		if (item.itemUid === Uids.populationMarker) {
			const location = item.location.space === coverageBoard ? "stationary" : "inventory";
			const checked = creditPopulationFn(
				item,
				after[index],
				phase === "retry" ? "afterRetry" : location,
			);
			assert.ok(checked, `Population marker ${item.id} must pulse after ${phase}.`);
			assert.deepEqual(
				after[index],
				checked.item,
				`Wrong population Outcomes after ${phase} for marker ${item.id}.`,
			);
			revisions += checked.revisions;
			return checked.item;
		}
		if (item.itemUid !== Uids.holder) return item;
		const timer = item.schedule?.[Uids.holderInterval];
		const counter = item.counters?.[Uids.holderCounter];
		assert.ok(timer && counter);
		const remaining = timer.remainingMs - SimulationStepMs;
		assert.ok(remaining >= 0);
		const pulsed = remaining === 0;
		const observed = after[index];
		assert.ok(observed && (!pulsed || observed.revision > item.revision));
		if (pulsed) revisions++;
		return {
			...item,
			revision: pulsed ? observed.revision : item.revision,
			counters: {
				[Uids.holderCounter]: {
					...counter,
					value: counter.value + Number(pulsed),
				},
			},
			schedule: {
				[Uids.holderInterval]: {
					remainingMs: pulsed ? intervalMs : remaining,
				},
			},
		};
	});
	assert.deepEqual(after, expected, "Keep exact Items, cells and credited timers across the Tick.");
	return revisions;
};
