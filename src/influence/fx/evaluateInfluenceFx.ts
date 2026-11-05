import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Effect } from "effect";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

export namespace evaluateInfluenceFx {
	export interface Props {
		readonly influence: InfluenceSchema.Type;
		readonly definitions: Pick<ItemSchema.Type, "uid" | "conditions">;
		readonly origin?: BoardLocationSchema.Type;
		readonly contextRuntime?: evaluateConditionFx.Props["contextRuntime"];
		readonly subjectItemId?: IdSchema.Type;
		readonly subject?: RuntimeItemSchema.Type;
	}

	export interface Result {
		readonly influence: InfluenceSchema.Type;
		readonly condition: evaluateConditionFx.Result;
	}
}

/** Evaluate the shared requirement; the consumer still owns its target and application. */
export const evaluateInfluenceFx = Effect.fnUntraced(function* ({
	influence,
	definitions,
	origin,
	subjectItemId,
	contextRuntime,
	subject,
}: evaluateInfluenceFx.Props) {
	const condition = yield* evaluateConditionFx({
		explain: false,
		conditionUid: influence.conditionUid,
		contextRuntime,
		subject,
		definitions,
		origin,
		subjectItemId,
	});
	return {
		influence,
		condition,
	} satisfies evaluateInfluenceFx.Result;
});
