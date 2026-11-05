import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";

/** Timer bodies are stored one level below their selection metadata. */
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
		(owner[kind]?.lines ?? []).map(({ line, available }, index) => ({
			line,
			available,
			path: [
				kind,
				"lines",
				index,
				"line",
			] satisfies Array<string | number>,
		})),
	);
