import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { Effect } from "effect";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { rollQuantityFx } from "./rollQuantityFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** A rejected item consumes no quantity randomness and is never replaced. */
export const resolveItemOutcomeFx = Effect.fn("resolveItemOutcomeFx")(function* ({
	definitions,
	outcome,
	origin,
	contextRuntime,
	subjectItemId,
}: {
	readonly definitions: evaluateConditionFx.Props["definitions"];
	readonly outcome: ItemOutcomeSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly contextRuntime?: RuntimeSchema.Type;
	readonly subjectItemId?: IdSchema.Type;
}) {
	const runtime = yield* readRuntimeFx();
	if (
		!(yield* evaluateConditionGateFx({
			definitions,
			origin,
			allow: outcome.enable,
			veto: outcome.disable,
			runtime,
			subjectItemId,

			contextRuntime,
		})).active
	)
		return undefined;
	return {
		type: "item",
		itemUid: outcome.itemUid,
		placement: outcome.placement,
		...(outcome.spaceUid === undefined
			? {}
			: {
					spaceUid: outcome.spaceUid,
				}),
		...(outcome.position === undefined
			? {}
			: {
					position: outcome.position,
				}),
		quantity: yield* rollQuantityFx({
			quantity: outcome.quantity,
		}),
	} satisfies ResolvedOutcome.Item;
});
