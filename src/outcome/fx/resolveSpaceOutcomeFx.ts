import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { Effect } from "effect";
import type { SpaceOutcomeSchema } from "~/outcome/schema/SpaceOutcomeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

export const resolveSpaceOutcomeFx = Effect.fn("resolveSpaceOutcomeFx")(function* ({
	definitions,
	outcome,
	ownerItemId,
	origin,
	contextRuntime,
}: {
	readonly definitions: evaluateConditionFx.Props["definitions"];
	readonly ownerItemId: IdSchema.Type;
	readonly outcome: SpaceOutcomeSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly contextRuntime?: RuntimeSchema.Type;
}) {
	const runtime = yield* readRuntimeFx();
	if (
		!(yield* evaluateConditionGateFx({
			definitions,
			origin,
			allow: outcome.enable,
			veto: outcome.disable,
			runtime,
			subjectItemId: ownerItemId,

			contextRuntime,
		})).active
	)
		return undefined;
	if (outcome.space === "previous") {
		const space = runtime.previousSpace;
		return space === undefined
			? undefined
			: ({
					type: "space",
					space,
				} satisfies ResolvedOutcome.Space);
	}
	if (outcome.space.type === "inventory")
		return {
			type: "inventory",
			ownerItemId,
			spaceUid: outcome.space.spaceUid,
		} satisfies ResolvedOutcome.Inventory;
	return {
		type: "space",
		space: readSpaceInstanceIdFn({
			spaceUid: outcome.space.spaceUid,
		}),
		spaceUid: outcome.space.spaceUid,
	} satisfies ResolvedOutcome.Space;
});
