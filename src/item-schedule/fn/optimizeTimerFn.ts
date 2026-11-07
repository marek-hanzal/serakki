import { optimizeLinePoolFn } from "~/production-line/fn/optimizeLinePoolFn";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";

/** Retains Interval identity and phase duration while simplifying its action. */
export const optimizeTimerFn = (
	timer: IntervalSchema.Type,
	translatedLineUids?: ReadonlySet<string>,
): IntervalSchema.Type => {
	if (timer.type !== undefined) return timer;
	const action = optimizeLinePoolFn(timer.lines, translatedLineUids, {
		allowRolls: true,
	});
	return action === timer.lines
		? timer
		: {
				uid: timer.uid,
				intervalMs: timer.intervalMs,
				...(Array.isArray(action)
					? {
							lines: action,
						}
					: action),
			};
};
