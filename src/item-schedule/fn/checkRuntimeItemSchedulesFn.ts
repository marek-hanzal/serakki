import type { ItemScheduleIssueSchema } from "~/item-schedule/schema/ItemScheduleIssueSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Validates phase/lifetime against the immutable schedule, including saved countdowns whose one-shot stimulus already fired. */
export const checkRuntimeItemSchedulesFn = (
	runtime: RuntimeSchema.Type,
): ItemScheduleIssueSchema.Type[] => {
	const issues: ItemScheduleIssueSchema.Type[] = [];
	for (const item of runtime.items) {
		const hasSchedule = item.item.lifetime !== undefined || item.item.interval !== undefined;
		const state = item.schedule;
		let reason: ItemScheduleIssueSchema.Type["reason"] | undefined;
		if (!hasSchedule) {
			if (state !== undefined) reason = "unexpected-state";
		} else if (state === undefined) reason = "missing-state";
		else if (
			item.item.interval === undefined
				? state.remainingIntervalMs !== undefined
				: state.remainingIntervalMs === undefined ||
					!Number.isSafeInteger(state.remainingIntervalMs) ||
					state.remainingIntervalMs <= 0 ||
					state.remainingIntervalMs > item.item.interval.intervalMs
		)
			reason = "invalid-phase";
		else if (
			item.item.lifetime === undefined
				? state.remainingDurationMs !== undefined
				: state.remainingDurationMs === undefined ||
					!Number.isSafeInteger(state.remainingDurationMs) ||
					state.remainingDurationMs < 0 ||
					state.remainingDurationMs > item.item.lifetime.durationMs
		)
			reason = "invalid-lifetime";
		if (reason !== undefined)
			issues.push({
				type: RuntimeCheckIssueEnumSchema.enum.ItemSchedule,
				itemId: item.id,
				reason,
			});
	}
	return issues;
};
