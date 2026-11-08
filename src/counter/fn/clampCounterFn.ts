import type { CounterBoundsSchema } from "~/counter/schema/CounterBoundsSchema";

/** Round once to whole hundredths, then saturate at explicit and technical bounds. */
export const clampCounterFn = (value: number, bounds: CounterBoundsSchema.Type): number => {
	const units = Math.min(
		Math.round((bounds.max ?? 1_000_000) * 100),
		Math.max(Math.round((bounds.min ?? -1_000_000) * 100), Math.round(value * 100)),
	);
	return units === 0 ? 0 : units / 100;
};
