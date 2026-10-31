import { Effect } from "effect";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readLineRuleBlockersFn } from "~/production-line/fn/readLineRuleBlockersFn";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Ongoing work rechecks only availability; visibility never pauses an admitted Job. */
export const resolveLiveJobRulesFx = Effect.fnUntraced(function* ({
	definitions,
	line,
	origin,
	runtime,
	subjectItemId,
}: {
	readonly definitions: evaluateConditionGateFx.Props["definitions"];
	readonly line: LineSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly subjectItemId: IdSchema.Type;
}) {
	const gate = yield* evaluateConditionGateFx({
		definitions,
		allow: line.enable,
		veto: line.disable,
		origin,
		runtime,
		subjectItemId,
	});
	return readLineRuleBlockersFn({
		line,
		gate,
	});
});
