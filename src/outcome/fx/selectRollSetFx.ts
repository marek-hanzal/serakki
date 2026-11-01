import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { Array, Effect, Option, pipe, Random } from "effect";

import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RollSetSchema } from "~/outcome/schema/RollSetSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace selectRollSetFx {
	export interface Props {
		readonly definitions: evaluateConditionFx.Props["definitions"];
		readonly set: OutcomeTableSchema.Type;
		readonly origin: BoardLocationSchema.Type;
		readonly contextRuntime?: RuntimeSchema.Type;
		readonly subject?: RuntimeItemSchema.Type;
		readonly subjectItemId?: IdSchema.Type;
	}
}

/**
 * Filters unavailable sets before selecting one by its relative weight.
 *
 * Every canonical set has one explicit positive relative weight.
 */
export const selectRollSetFx = Effect.fn("selectRollSetFx")(function* ({
	definitions,
	set,
	origin,
	contextRuntime,
	subject,
	subjectItemId,
}: selectRollSetFx.Props) {
	const runtime = yield* readRuntimeFx();
	const available: RollSetSchema.Type[] = [];
	for (const candidate of set) {
		if (
			(yield* evaluateConditionGateFx({
				definitions,
				origin,
				allow: candidate.enable,
				veto: candidate.disable,
				runtime,
				subjectItemId,

				contextRuntime,
				subject,
			})).active
		)
			available.push(candidate);
	}
	if (available.length === 0) return undefined;
	if (available.length === 1) {
		return available[0];
	}

	const [totalWeight, weightedSet] = Array.mapAccum(
		available,
		0,
		(accumulatedWeight, candidate) => {
			const maximumWeight = accumulatedWeight + candidate.weight;

			return [
				maximumWeight,
				{
					candidate,
					maximumWeight,
				},
			] as const;
		},
	);
	const selectedWeight = yield* Random.nextBetween(0, totalWeight);

	return pipe(
		weightedSet,
		Array.findFirst(({ maximumWeight }) => {
			return selectedWeight < maximumWeight;
		}),
		Option.map(({ candidate }) => candidate),
		Option.getOrElse(() => available[available.length - 1]),
	);
});
