import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { readTimerLinesFn } from "./readTimerLinesFn";

/** Enumerates timer Lines and their gates relative to the authored owner. */
export const readTimerLineEntriesFn = (owner: {
	readonly interval?: IntervalSchema.Type;
	readonly lifetime?: LifetimeSchema.Type;
}) =>
	(
		[
			"interval",
			"lifetime",
		] as const
	).flatMap((kind) =>
		(readTimerLinesFn(owner, kind) ?? []).map((line, index) => ({
			line,
			available: line.available,
			path: [
				kind,
				"lines",
				index,
			] satisfies Array<string | number>,
		})),
	);
