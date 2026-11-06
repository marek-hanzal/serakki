import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import { optimizeTimerFn } from "./optimizeTimerFn";

/** Removes a recipe wrapper when neither selection nor the authored Line carries meaning. */
export const optimizeLifetimeFn = (
	timer: LifetimeSchema.Type | undefined,
	translatedLineUids?: ReadonlySet<string>,
): LifetimeSchema.Type | undefined => {
	if (timer === undefined || timer.type === "sequence") return timer;
	const optimized = optimizeTimerFn(timer);
	if (optimized.lines.length !== 1) return optimized;
	const [line] = optimized.lines;
	if (
		line.input.length > 0 ||
		line.available !== undefined ||
		line.description !== undefined ||
		translatedLineUids?.has(line.uid)
	)
		return optimized;
	const direct = DirectOutcomeSequenceSchema.safeParse(line.outcome);
	return direct.success
		? {
				...direct.data,
				durationMs: timer.durationMs,
			}
		: optimized;
};
