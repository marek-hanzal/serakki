import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readScheduleStateIssueFn } from "~/item-schedule/fn/readScheduleStateIssueFn";
import type { ItemScheduleIssueSchema } from "~/item-schedule/schema/ItemScheduleIssueSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Validates phase/lifetime against the immutable schedule, including saved countdowns whose one-shot stimulus already fired. */
export const checkRuntimeItemSchedulesFn = (
	runtime: RuntimeSchema.Type,
	items: readonly RuntimeItemSchema.Type[] = runtime.items,
): ItemScheduleIssueSchema.Type[] => {
	const issues: ItemScheduleIssueSchema.Type[] = [];
	for (const item of items) {
		const reason = readScheduleStateIssueFn({
			interval: item.item.interval,
			lifetime: item.item.lifetime,
			state: item.schedule,
		});
		if (reason !== undefined)
			issues.push({
				type: RuntimeCheckIssueEnumSchema.enum.ItemSchedule,
				itemId: item.id,
				reason,
			});
	}
	return issues;
};
