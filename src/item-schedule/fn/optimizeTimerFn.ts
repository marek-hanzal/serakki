import { optimizeLinePoolFn } from "~/production-line/fn/optimizeLinePoolFn";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { isMatching, match, P } from "ts-pattern";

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
	const action = optimizeLinePoolFn(timer.lines, translatedLineUids, {
		carryAvailability: isMatching(
			{
				intervalMs: P.number,
			},
			timer,
		),
	});
	if (Array.isArray(action))
		return action === timer.lines
			? timer
			: {
					...timer,
					lines: action,
				};
	return match(timer)
		.with(
			{
				intervalMs: P.select(P.number),
			},
			(intervalMs) => ({
				...action,
				intervalMs,
			}),
		)
		.with(
			{
				durationMs: P.select(P.number),
			},
			(durationMs) => ({
				...action,
				durationMs,
			}),
		)
		.exhaustive();
}
