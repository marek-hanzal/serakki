import type { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import type { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { normalizeCounterNumberFn } from "~/counter/fn/normalizeCounterNumberFn";
/** Every fresh identity starts with its definition's explicit Counter values. */
export const createCounterStatesFn = (
	definitions: readonly InitialCounterSchema.Type[],
): Record<string, CounterStateSchema.Type> | undefined => {
	if (definitions.length === 0) return undefined;
	return Object.fromEntries(
		definitions.map((definition) => {
			return [
				definition.uid,
				{
					value: normalizeCounterNumberFn(definition.initial),
					...(definition.min === undefined
						? {}
						: {
								min: definition.min,
							}),
					...(definition.max === undefined
						? {}
						: {
								max: definition.max,
							}),
				},
			];
		}),
	);
};
