import { optimizeWeightedLinesFn } from "~/production-line/fn/optimizeWeightedLinesFn";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import { match, P } from "ts-pattern";

/** Removes a recipe wrapper only when its selection, inputs and identity have no effect. */
export function optimizeTimerFn(
	timer: IntervalSchema.Type | undefined,
	translatedLineUids?: ReadonlySet<string>,
): IntervalSchema.Type | undefined;
export function optimizeTimerFn(
	timer: LifetimeSchema.Type | undefined,
	translatedLineUids?: ReadonlySet<string>,
): LifetimeSchema.Type | undefined;
export function optimizeTimerFn(
	timer: IntervalSchema.Type | LifetimeSchema.Type | undefined,
	translatedLineUids?: ReadonlySet<string>,
): IntervalSchema.Type | LifetimeSchema.Type | undefined {
	if (timer === undefined || timer.type === "sequence") return timer;
	const lines = optimizeWeightedLinesFn(timer.lines);
	const optimized =
		lines === timer.lines
			? timer
			: {
					...timer,
					lines,
				};
	if (lines.length !== 1) return optimized;
	const [line] = lines;
	if (
		line.input.length > 0 ||
		line.available !== undefined ||
		line.description !== undefined ||
		translatedLineUids?.has(line.uid)
	)
		return optimized;
	const direct = DirectOutcomeSequenceSchema.safeParse(line.outcome);
	if (!direct.success) return optimized;
	return match(timer)
		.with(
			{
				intervalMs: P.select(P.number),
			},
			(intervalMs) => ({
				...direct.data,
				intervalMs,
			}),
		)
		.with(
			{
				durationMs: P.select(P.number),
			},
			(durationMs) => ({
				...direct.data,
				durationMs,
			}),
		)
		.exhaustive();
}
