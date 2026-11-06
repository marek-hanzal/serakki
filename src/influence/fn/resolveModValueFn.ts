import { match } from "ts-pattern";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import type { ModValueSchema } from "~/influence/schema/ModValueSchema";

/** Work in the authored units and round the combined result once. */
export const resolveModValueFn = (
	{ base, influences }: ModValueSchema.Type,
	isActiveFn: (influence: InfluenceSchema.Type, index: number) => boolean,
	unitsPerValue = 1,
): number => {
	if (!influences?.length) return base;
	let scaled = Math.round(base * unitsPerValue);
	let adjustment = 0;
	for (const [index, influence] of influences.entries()) {
		if (!isActiveFn(influence, index)) continue;
		match(influence.modifier)
			.with(
				{
					type: "multiplier",
				},
				({ multiplier }) => {
					scaled *= multiplier;
				},
			)
			.with(
				{
					type: "adjustment",
				},
				({ adjust }) => {
					adjustment += Math.round(adjust * unitsPerValue);
				},
			)
			.exhaustive();
	}
	return Math.round(scaled + adjustment) / unitsPerValue;
};
