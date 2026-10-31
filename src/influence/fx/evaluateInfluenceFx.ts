import { Effect } from "effect";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { InfluenceNotFoundError } from "~/influence/error/InfluenceNotFoundError";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

export namespace evaluateInfluenceFx {
	export interface Props {
		readonly influenceUid: IdSchema.Type;
		readonly origin?: BoardLocationSchema.Type;
		readonly subjectItemId?: IdSchema.Type;
	}

	export interface Result {
		readonly influence: InfluenceSchema.Type;
		readonly condition: evaluateConditionFx.Result;
	}
}

/** Evaluate the shared requirement; the consumer still owns its target and application. */
export const evaluateInfluenceFx = Effect.fn("evaluateInfluenceFx")(function* ({
	influenceUid,
	origin,
	subjectItemId,
}: evaluateInfluenceFx.Props) {
	const config = yield* GameConfigFx;
	const influence = config.influences.find(({ uid }) => uid === influenceUid);
	if (influence === undefined)
		return yield* new InfluenceNotFoundError({
			influenceUid,
		});
	const condition = yield* evaluateConditionFx({
		conditionUid: influence.conditionUid,
		origin,
		subjectItemId,
	});
	return {
		influence,
		condition,
	} satisfies evaluateInfluenceFx.Result;
});
