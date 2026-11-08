import type { CounterSchema } from "~/counter/schema/CounterSchema";
import type { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { normalizeCounterNumberFn } from "~/counter/fn/normalizeCounterNumberFn";
/** Every fresh identity starts with its definition's explicit Counter values. */
export const createCounterStatesFn = (
	definitions: readonly CounterSchema.Type[],
): Record<string, CounterStateSchema.Type> | undefined => {
	if (definitions.length === 0) return undefined;
	return Object.fromEntries(
		definitions.map((definition) => {
			return [
				definition.uid,
				{
					value: normalizeCounterNumberFn(definition.initial),
				},
			];
		}),
	);
};
