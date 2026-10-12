import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";

export namespace resolveInputMaterialFn {
	export interface Props {
		readonly input: MaterialSchema.Type;
		readonly storedQuantity: NonNegativeIntegerSchema.Type;
		/** Supply whose terminal lifecycle has not started; omission uses all stored roots. */
		readonly usableQuantity?: NonNegativeIntegerSchema.Type;
	}
}

/** Resolves usable supply independently of the roots still occupying a material slot. */
export const resolveInputMaterialFn = ({
	input,
	storedQuantity,
	usableQuantity = storedQuantity,
}: resolveInputMaterialFn.Props) => {
	const required = input.quantity;
	const ready = usableQuantity >= required.min;
	const maxStoredQuantity = required.max;

	return {
		type: input.type,
		mode: input.mode,
		required,
		storedQuantity,
		maxStoredQuantity,
		runQuantity: ready ? Math.min(usableQuantity, required.max ?? usableQuantity) : 0,
		missingQuantity: Math.max(0, required.min - usableQuantity),
		availableCapacity:
			maxStoredQuantity === undefined
				? undefined
				: Math.max(0, maxStoredQuantity - storedQuantity),
		ready,
	} satisfies InputRun.MaterialResolution;
};
