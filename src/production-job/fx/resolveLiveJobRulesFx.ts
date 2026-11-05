import { Effect } from "effect";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readLineRuleBlockersFn } from "~/production-line/fn/readLineRuleBlockersFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Ongoing work rechecks only availability; visibility never pauses an admitted Job. */
export const resolveLiveJobRulesFx = Effect.fnUntraced(function* ({
	definitions,
	available,
	origin,
	runtime,
	subjectItemId,
}: {
	readonly definitions: evaluateConditionGateFx.Props["definitions"];
	readonly available?: IdSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly subjectItemId: IdSchema.Type;
}) {
	const gate = yield* evaluateConditionGateFx({
		definitions,
		conditionUid: available,

		origin,
		runtime,
		subjectItemId,
	});
	return readLineRuleBlockersFn({
		conditionUid: available,
		gate,
	});
});
