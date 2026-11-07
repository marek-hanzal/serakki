import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";

export namespace resolveInputMaterialFn {
	export interface Props {
		readonly input: MaterialSchema.Type;
		readonly availableQuantity: NonNegativeIntegerSchema.Type;
	}
}

/** Reports this slot's disjoint allocation, without claiming or spending stock. */
export const resolveInputMaterialFn = ({
	input,
	availableQuantity,
}: resolveInputMaterialFn.Props) => {
	const required = input.quantity;

	return {
		type: input.type,
		required,
		availableQuantity,
		missingQuantity: Math.max(0, required - availableQuantity),
		ready: availableQuantity === required,
	} satisfies InputRun.MaterialResolution;
};
