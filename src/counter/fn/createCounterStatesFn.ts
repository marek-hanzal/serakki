import type { CounterSchema } from "~/counter/schema/CounterSchema";
import type { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
/** Every fresh identity starts with its definition's explicit values and base bounds. */
export const createCounterStatesFn = (
	definitions: readonly CounterSchema.Type[],
): Record<string, CounterStateSchema.Type> | undefined => {
	if (definitions.length === 0) return undefined;
	return Object.fromEntries(
		definitions.map((definition) => {
			return [
				definition.uid,
				{
					min: definition.min?.base,
					max: definition.max?.base,
					value: definition.initial,
				},
			];
		}),
	);
};
