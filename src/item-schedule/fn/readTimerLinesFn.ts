import type { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";
import { match, P } from "ts-pattern";

export namespace readTimerLinesFn {
	export type Action<Line> =
		| {
				readonly type?: never;
				readonly lines: readonly Line[];
		  }
		| {
				readonly type: DirectOutcomePlanSchema.Type["type"];
		  };
}

/** Reads one Interval's pool, including incomplete Studio Line drafts. */
export const readTimerLinesFn = <Line>(
	timer: readTimerLinesFn.Action<Line> | undefined,
): readonly Line[] | undefined =>
	match(timer)
		.with(undefined, () => undefined)
		.with(
			{
				type: P.union("sequence", "roll", "roll-set"),
			},
			() => undefined,
		)
		.otherwise(({ lines }) => lines);
