import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import type { CounterStateIssueSchema } from "~/counter/schema/CounterStateIssueSchema";

/** Actual instance equipment is independent of the Item's creation defaults. */
export const checkCounterStatesFn = (
	runtime: RuntimeSchema.Type,
	config: Pick<GameConfig, "counters">,
	items: readonly RuntimeItemSchema.Type[] = runtime.items,
): CounterStateIssueSchema.Type[] => {
	const issues: CounterStateIssueSchema.Type[] = [];
	for (const item of items) {
		for (const [counterKey, state] of Object.entries(item.counters ?? {})) {
			const counterUid = Number(counterKey);
			const parsed = CounterStateSchema.safeParse(state);
			let reason: CounterStateIssueSchema.Type["reason"] | undefined;
			if (!config.counters.some(({ uid }) => uid === counterUid)) reason = "unexpected";
			else if (
				!parsed.success ||
				!Object.is(parsed.data.value, state.value) ||
				!Object.is(parsed.data.min, state.min) ||
				!Object.is(parsed.data.max, state.max)
			)
				reason = "invalid";
			if (reason !== undefined)
				issues.push({
					type: "item:counter",
					itemId: item.id,
					counterUid,
					reason,
				});
		}
	}
	return issues;
};
