import type { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";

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

/** Reads authored timer pools, including incomplete Studio Line drafts. */
export const readTimerLinesFn = <Line>(
	owner: {
		readonly interval?: readTimerLinesFn.Action<Line>;
		readonly lifetime?: readTimerLinesFn.Action<Line>;
	},
	kind: "interval" | "lifetime",
): readonly Line[] | undefined => {
	const timer = owner[kind];
	return timer?.type === undefined ? timer?.lines : undefined;
};
