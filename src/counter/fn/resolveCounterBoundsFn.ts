import { match } from "ts-pattern";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import { CounterBoundsSchema } from "~/counter/schema/CounterBoundsSchema";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";

/** Each endpoint scales its authored base, then receives signed adjustments; round once. */
export const resolveCounterBoundsFn = (
	counter: CounterSchema.Type,
	influences: readonly {
		readonly influence: InfluenceSchema.Type;
		readonly condition: {
			readonly active: boolean;
		};
	}[],
): CounterBoundsSchema.Type | undefined => {
	const factors = {
		min: 1,
		max: 1,
	};
	const adjustments = {
		min: 0,
		max: 0,
	};
	for (const { influence, condition } of influences) {
		const compatible = match(influence.modifier)
			.with(
				{
					type: "counter-multiplier",
				},
				({ bound, multiplier }) => {
					if (counter[bound] === undefined) return false;
					if (condition.active) factors[bound] *= multiplier;
					return true;
				},
			)
			.with(
				{
					type: "counter-adjustment",
				},
				({ bound, adjust }) => {
					if (counter[bound] === undefined) return false;
					if (condition.active) adjustments[bound] += Math.round(adjust * 100);
					return true;
				},
			)
			.otherwise(() => false);
		if (!compatible) return undefined;
	}
	const endpointFn = (bound: "min" | "max") => {
		const base = counter[bound];
		return base === undefined
			? undefined
			: Math.round(Math.round(base * 100) * factors[bound] + adjustments[bound]) / 100;
	};
	const parsed = CounterBoundsSchema.safeParse({
		min: endpointFn("min"),
		max: endpointFn("max"),
	});
	return parsed.success ? parsed.data : undefined;
};
