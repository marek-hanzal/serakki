import type { CounterSchema } from "~/counter/schema/CounterSchema";
import type { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { clampCounterFn } from "./clampCounterFn";

/** Fresh definitions initialize explicitly; in-place replacement preserves matching technical names. */
export const createCounterStatesFn = (
	definitions: readonly CounterSchema.Type[],
	previous?: {
		readonly definitions: readonly CounterSchema.Type[];
		readonly states?: Readonly<Record<string, CounterStateSchema.Type>>;
	},
): Record<string, CounterStateSchema.Type> | undefined => {
	if (definitions.length === 0) return undefined;
	return Object.fromEntries(
		definitions.map((definition) => {
			const retained = previous?.definitions.find(
				(counter) => counter.name === definition.name,
			);
			const value =
				retained === undefined ? undefined : previous?.states?.[retained.uid]?.value;
			return [
				definition.uid,
				{
					min: definition.min,
					max: definition.max,
					value: clampCounterFn(value ?? definition.initial, definition),
				},
			];
		}),
	);
};
