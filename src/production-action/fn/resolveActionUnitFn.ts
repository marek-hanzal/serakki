import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readItemRemainingUnitsFn } from "~/production-action/fn/readItemRemainingUnitsFn";
import type { UnitCostSchema } from "~/production-input/schema/UnitCostSchema";
import type { InputRun } from "~/production-input/type/InputRun";

export namespace resolveActionUnitFn {
	export interface Props {
		readonly cost: UnitCostSchema.Type["cost"];
		readonly payer: RuntimeItemSchema.Type;
		readonly reservedUnits: ReadonlyMap<IdSchema.Type, number>;
	}

	export interface Result {
		readonly ready: boolean;
		readonly plan?: InputRun.UnitPlan;
	}
}

/** Resolves one action cost for its already selected payer in the pinned Runtime. */
export const resolveActionUnitFn = ({ cost, payer, reservedUnits }: resolveActionUnitFn.Props) => {
	const remainingUnits = readItemRemainingUnitsFn(payer);
	const reservedCost = reservedUnits.get(payer.id) ?? 0;
	if (remainingUnits === undefined || remainingUnits - reservedCost < cost) {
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
