import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { Effect } from "effect";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

export namespace evaluateConditionGateFx {
	export interface Props {
		readonly definitions: evaluateConditionFx.Props["definitions"];
		readonly conditionUid?: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly contextRuntime?: RuntimeSchema.Type;
		readonly subject?: RuntimeItemSchema.Type;
		readonly origin?: BoardLocationSchema.Type;
		readonly subjectItemId?: IdSchema.Type;
		readonly explain?: boolean;
	}
	export type Result =
		| evaluateConditionFx.Result
		| {
				readonly active: true;
				readonly conditionUid?: never;
				readonly ruleSetUid?: never;
				readonly ruleIndex?: never;
				readonly hint?: never;
		  };
}

/** Omission permits the capability without inventing a Condition or primitive provenance. */
export const evaluateConditionGateFx = Effect.fnUntraced(function* ({
	definitions,
	conditionUid,
	runtime,
	contextRuntime,
	subject,
	origin,
	subjectItemId,
	explain,
}: evaluateConditionGateFx.Props) {
	if (conditionUid === undefined)
		return {
			active: true,
		} satisfies evaluateConditionGateFx.Result;
	return yield* evaluateConditionFx({
		conditionUid,
		definitions,
		origin,
		subjectItemId,
		contextRuntime,
		subject,
		explain,
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
