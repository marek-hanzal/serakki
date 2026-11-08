import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import type { CounterStateIssueSchema } from "~/counter/schema/CounterStateIssueSchema";

/** Commit and hydration validate values against the exact owner's immutable definitions. */
export const checkCounterStatesFn = (
	runtime: RuntimeSchema.Type,
	items: readonly RuntimeItemSchema.Type[] = runtime.items,
): CounterStateIssueSchema.Type[] => {
	const issues: CounterStateIssueSchema.Type[] = [];
	for (const item of items) {
		const definitions = item.item.counters ?? [];
		for (const definition of definitions) {
			const state = item.counters?.[definition.uid];
			const parsed = CounterStateSchema.safeParse(state);
			let reason: CounterStateIssueSchema.Type["reason"] | undefined;
			if (!Object.hasOwn(item.counters ?? {}, definition.uid)) reason = "missing";
			else if (
				state === undefined ||
				!parsed.success ||
				!Object.is(parsed.data.value, state.value)
			)
				reason = "invalid";
			else if (
				(definition.min !== undefined && state.value < definition.min) ||
				(definition.max !== undefined && state.value > definition.max)
			)
				reason = "invalid";
			if (reason !== undefined)
				issues.push({
					type: "item:counter",
					itemId: item.id,
					counterUid: definition.uid,
					reason,
				});
		}
		for (const uid of Object.keys(item.counters ?? {})) {
			if (!definitions.some((counter) => counter.uid === uid))
				issues.push({
					type: "item:counter",
					itemId: item.id,
					counterUid: uid,
					reason: "unexpected",
				});
		}
	}
	return issues;
};
