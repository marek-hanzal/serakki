import type { InputSchema } from "~/production-input/schema/InputSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

export namespace projectItemLineInputsFn {
	export interface Props {
		readonly inputs: readonly InputSchema.Type[];
		readonly readiness?: readonly InputRun.Resolution["resolution"][];
		readonly paid: boolean;
	}

	export interface Input {
		readonly inputIndex: number;
		readonly selector: SelectorSchema.Type;
		readonly distance: MaterialSchema.Type["query"]["distance"];
		readonly quantity: MaterialSchema.Type["quantity"];
		readonly availableQuantity?: number;
		readonly ready?: boolean;
		readonly paid: boolean;
	}
}

/** Projects one read's material facts; existing work proves consumption without retaining a ledger. */
export const projectItemLineInputsFn = ({
	inputs,
	readiness,
	paid,
}: projectItemLineInputsFn.Props): readonly projectItemLineInputsFn.Input[] =>
	inputs.map((input, inputIndex) => ({
		inputIndex,
		selector: input.query.selector,
		distance: input.query.distance,
		quantity: input.quantity,
		availableQuantity: paid ? undefined : readiness?.[inputIndex]?.availableQuantity,
		ready: paid ? true : readiness?.[inputIndex]?.ready,
		paid,
	}));
