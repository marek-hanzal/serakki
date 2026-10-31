import { Effect } from "effect";
import type { InputRun } from "~/production-input/type/InputRun";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { resolveActionUnitSpendsFx } from "~/production-action/fx/resolveActionUnitSpendsFx";
import { spendActionUnitValueFx } from "~/production-action/fx/spendActionUnitValueFx";

/** Settles only values; callers run their Outcomes before reacting to the returned zeroes. */
export const settleActionUnitValuesFx = Effect.fn("settleActionUnitValuesFx")(function* ({
	units,
	runtime,
}: {
	readonly units: readonly InputRun.UnitPlan[];
	readonly runtime: RuntimeSchema.Type;
}) {
	const spends = yield* resolveActionUnitSpendsFx({
		units,
		runtime,
	});
	let draft = runtime;
	const facts: EngineFact[] = [];
	const depletedItemIds: IdSchema.Type[] = [];
	for (const spend of spends) {
		const result = yield* spendActionUnitValueFx({
			...spend,
			runtime: draft,
		});
		draft = result.runtime;
		facts.push(...result.facts);
		if (result.depleted) depletedItemIds.push(spend.itemId);
	}
	return {
		runtime: draft,
		facts,
		depletedItemIds,
	};
});
