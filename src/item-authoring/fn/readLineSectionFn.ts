import type { LineSchema } from "~/production-line/schema/LineSchema";
import { match } from "ts-pattern";

/** The line's authored trigger and terminal cause own its Editor section. */
export const readLineSectionFn = (
	line: Pick<LineSchema.Type, "trigger" | "terminationCause">,
): "production" | "interval" | "lifetime" | "units" => {
	return match(line)
		.with(
			{
				trigger: "clock-interval",
			},
			() => "interval" as const,
		)
		.with(
			{
				trigger: "item-termination",
				terminationCause: "depleted",
			},
			() => "units" as const,
		)
		.with(
			{
				trigger: "item-termination",
			},
			() => "lifetime" as const,
		)
		.otherwise(() => "production" as const);
};
