import { match } from "ts-pattern";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";

/** Describes authored settings without calculating an effective runtime value. */
export const readInfluenceChangeLabelFn = (modifier: InfluenceSchema.Type["modifier"]): string =>
	match(modifier)
		.with(
			{
				type: "duration-multiplier",
			},
			({ multiplier }) => `Duration × ${multiplier}`,
		)
		.with(
			{
				type: "duration-adjustment",
			},
			({ adjustMs }) => `Duration ${adjustMs >= 0 ? "+" : "−"}${Math.abs(adjustMs) / 1000} s`,
		)
		.exhaustive();
