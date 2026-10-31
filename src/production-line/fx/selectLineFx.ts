import { Effect, Random } from "effect";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

/** Gates filter the authored pool before one weighted draw; inputs do not bias selection. */
export const selectLineFx = Effect.fn("selectLineFx")(function* ({
	lines,
	origin,
	subjectItemId,
	runtime,
	randomSeed,
}: {
	readonly lines: readonly LineSchema.Type[];
	readonly origin: BoardLocationSchema.Type;
	readonly subjectItemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly randomSeed: string;
}) {
	const pool: LineSchema.Type[] = [];
	for (const line of lines)
		if (
			(yield* evaluateConditionGateFx({
				allow: line.enable,
				veto: line.disable,
				origin,
				subjectItemId,
				runtime,
			})).active
		)
			pool.push(line);
	if (pool.length < 2) return pool[0];

	let draw = yield* Random.nextBetween(
		0,
		pool.reduce((total, line) => total + line.weight, 0),
	).pipe(Random.withSeed(randomSeed));
	for (const line of pool) {
		draw -= line.weight;
		if (draw < 0) return line;
	}
	return pool[pool.length - 1];
});
