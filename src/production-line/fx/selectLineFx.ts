import { Effect, Random } from "effect";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace selectLineFx {
	export interface Candidate {
		readonly line: LineSchema.Type;
		readonly weight: LineReferenceSchema.Type["weight"];
	}
}

/** Gates filter the authored pool before one weighted draw; inputs do not bias selection. */
export const selectLineFx = Effect.fn("selectLineFx")(function* ({
	definitions,
	lines,
	origin,
	subjectItemId,
	runtime,
	randomSeed,
}: {
	readonly definitions: evaluateConditionGateFx.Props["definitions"];
	readonly lines: readonly selectLineFx.Candidate[];
	readonly origin: BoardLocationSchema.Type;
	readonly subjectItemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly randomSeed: string;
}) {
	const pool: selectLineFx.Candidate[] = [];
	for (const candidate of lines)
		if (
			(yield* evaluateConditionGateFx({
				definitions,
				allow: candidate.line.enable,
				veto: candidate.line.disable,
				origin,
				subjectItemId,
				runtime,
			})).active
		)
			pool.push(candidate);
	if (pool.length < 2) return pool[0]?.line;

	let draw = yield* Random.nextBetween(
		0,
		pool.reduce((total, candidate) => total + candidate.weight, 0),
	).pipe(Random.withSeed(randomSeed));
	for (const candidate of pool) {
		draw -= candidate.weight;
		if (draw < 0) return candidate.line;
	}
	return pool[pool.length - 1]?.line;
});
