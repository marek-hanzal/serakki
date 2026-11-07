import { match } from "ts-pattern";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";

export namespace readInfluenceChangeLabelFn {
	export type Target = "duration";
}

/** Describes the change in its owning field's units. */
export const readInfluenceChangeLabelFn = (
	modifier: InfluenceSchema.Type["modifier"],
	target: readInfluenceChangeLabelFn.Target,
): string => {
	const label = {
		duration: "Duration",
	}[target];
	return match(modifier)
		.with(
			{
				type: "multiplier",
			},
			({ multiplier }) => `${label} × ${multiplier}`,
		)
		.with(
			{
				type: "adjustment",
			},
			({ adjust }) => {
				const sign = adjust >= 0 ? "+" : "−";
				const amount = Math.abs(adjust);
				return `${label} ${sign}${amount / 1000} s`;
			},
		)
		.exhaustive();
};
