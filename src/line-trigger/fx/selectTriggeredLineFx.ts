import { MergeRandomSeedFx } from "~/item-merge/context/MergeRandomSeedFx";
import { Effect, Random } from "effect";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { LineTriggerEnumSchema } from "~/production-line/schema/LineTriggerEnumSchema";
import type { TerminationCauseSchema } from "~/item-terminal/schema/TerminationCauseSchema";

/** Filters rules before one weighted draw; visibility and input admission do not bias the pool. */
export const selectTriggeredLineFx = Effect.fn("selectTriggeredLineFx")(function* ({
	item,
	runtime,
	trigger,
	terminationCause,
	origin,
	randomSeed,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly trigger: LineTriggerEnumSchema.Type;
	readonly terminationCause?: TerminationCauseSchema.Type;
	readonly origin?: BoardLocationSchema.Type;
	readonly randomSeed: string;
}) {
	const boardOrigin = origin ?? (item.location.scope === "board" ? item.location : undefined);
	if (boardOrigin === undefined) return undefined;
	const pool: LineSchema.Type[] = [];
	for (const line of item.item.lines) {
		if (line.trigger !== trigger) continue;
		if (trigger === "item-termination" && line.terminationCause !== terminationCause) continue;
		const gate = yield* evaluateConditionGateFx({
			allow: line.enable,
			veto: line.disable,
			origin: boardOrigin,
			subjectItemId: item.id,
			runtime,
		});
		if (gate.active) pool.push(line);
	}
	if (pool.length < 2) return pool[0];
	const totalWeight = pool.reduce((total, line) => total + line.weight, 0);
	const inheritedSeedFx = yield* MergeRandomSeedFx;
	const seed =
		inheritedSeedFx === undefined
			? randomSeed
			: `serakki:placement-terminal-line:v1:${yield* inheritedSeedFx}`;
	let draw = yield* Random.nextBetween(0, totalWeight).pipe(Random.withSeed(seed));
	for (const line of pool) {
		draw -= line.weight;
		if (draw < 0) return line;
	}
	return pool[pool.length - 1];
});
