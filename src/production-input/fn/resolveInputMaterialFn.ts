import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";

export namespace resolveInputMaterialFn {
	export interface Props {
		readonly input: MaterialSchema.Type;
		readonly storedQuantity: NonNegativeIntegerSchema.Type;
	}
}

/** Resolves whether the stored material cohort exactly satisfies one input. */
export const resolveInputMaterialFn = ({ input, storedQuantity }: resolveInputMaterialFn.Props) => {
	const required = input.quantity;

	return {
		type: input.type,
		mode: input.mode,
		required,
		storedQuantity,
		missingQuantity: Math.max(0, required - storedQuantity),
		ready: storedQuantity === required,
	} satisfies InputRun.MaterialResolution;
};
