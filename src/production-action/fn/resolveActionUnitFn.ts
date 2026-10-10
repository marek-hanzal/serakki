import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readItemRemainingUnitsFn } from "~/production-action/fn/readItemRemainingUnitsFn";
import type { UnitCostSchema } from "~/production-input/schema/UnitCostSchema";
import type { InputRun } from "~/production-input/type/InputRun";

export namespace resolveActionUnitFn {
	export interface Props {
		readonly cost: UnitCostSchema.Type["cost"];
		readonly payer: RuntimeItemSchema.Type;
		readonly ownerItemId: IdSchema.Type;
		readonly reservedUnits: ReadonlyMap<IdSchema.Type, number>;
		readonly runtime: RuntimeSchema.Type;
	}

	export interface Result {
		readonly ready: boolean;
		readonly plan?: InputRun.UnitPlan;
	}
}

/** Resolves one action cost for its already selected payer in the pinned Runtime. */
export const resolveActionUnitFn = ({
	cost,
	payer,
	ownerItemId,
	reservedUnits,
	runtime,
}: resolveActionUnitFn.Props) => {
	const remainingUnits = readItemRemainingUnitsFn(payer);
	const reservedCost = reservedUnits.get(payer.id) ?? 0;
	if (remainingUnits === undefined || remainingUnits - reservedCost < cost) {
		return {
			ready: false,
		} satisfies resolveActionUnitFn.Result;
	}
	// An idle external payer cannot be removed while its queue owns the identity.
	// Include earlier input costs; self starts and active payers retain a job through depletion.
	if (
		payer.id !== ownerItemId &&
		remainingUnits === reservedCost + cost &&
		runtime.jobQueue.some((request) => request.ownerItemId === payer.id) &&
		!runtime.jobs.some((job) => job.ownerItemId === payer.id)
	) {
		return {
			ready: false,
		} satisfies resolveActionUnitFn.Result;
	}

	return {
		ready: true,
		plan: {
			itemId: payer.id,
			cost,
		},
	} satisfies resolveActionUnitFn.Result;
};
