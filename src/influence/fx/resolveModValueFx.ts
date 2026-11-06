import { Effect } from "effect";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { resolveModValueFn } from "~/influence/fn/resolveModValueFn";
import type { ModValueSchema } from "~/influence/schema/ModValueSchema";

export namespace resolveModValueFx {
	export interface Props extends Omit<evaluateConditionFx.Props, "conditionUid" | "explain"> {
		readonly value: ModValueSchema.Type;
		readonly unitsPerValue?: number;
	}
}

/** All influences share the snapshot and subject supplied by the caller. */
export const resolveModValueFx = Effect.fnUntraced(function* ({
	value,
	unitsPerValue,
	...context
}: resolveModValueFx.Props) {
	if (!value.influences?.length) return value.base;
	const active = yield* Effect.forEach(value.influences, ({ conditionUid }) =>
		evaluateConditionFx({
			...context,
			conditionUid,
			explain: false,
		}),
	);
	return resolveModValueFn(value, (_, index) => active[index].active, unitsPerValue);
});
