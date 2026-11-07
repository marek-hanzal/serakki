import { optimizeLinePoolFn } from "~/production-line/fn/optimizeLinePoolFn";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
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
	if (timer === undefined || timer.type !== undefined) return timer;
	return match(timer)
		.with(
			{
				intervalMs: P.number,
			},
			(interval) => {
				const action = optimizeLinePoolFn(interval.lines, translatedLineUids, {
					allowRolls: true,
				});
				return action === interval.lines
					? interval
					: {
							intervalMs: interval.intervalMs,
							...(Array.isArray(action)
								? {
										lines: action,
									}
								: action),
						};
			},
		)
		.otherwise((lifetime) => {
			const action = optimizeLinePoolFn(lifetime.lines, translatedLineUids);
			return action === lifetime.lines
				? lifetime
				: {
						durationMs: lifetime.durationMs,
						...(Array.isArray(action)
							? {
									lines: action,
								}
							: action),
					};
		});
}
