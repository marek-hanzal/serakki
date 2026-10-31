import { MergeRandomSeedFx } from "~/item-merge/context/MergeRandomSeedFx";
import { Effect, Random } from "effect";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { LineExecutionDefinition } from "~/line-execution/type/LineExecutionDefinition";
import { LineTriggerEnumSchema } from "~/line-execution/schema/LineTriggerEnumSchema";
import { readItemLineExecutionsFn } from "~/line-execution/fn/readItemLineExecutionsFn";
import { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import { match } from "ts-pattern";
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
	const references = match({
		trigger,
		terminationCause,
	})
		.with(
			{
				trigger: "clock-interval",
			},
			() => item.item.interval?.lines ?? [],
		)
		.with(
			{
				trigger: "item-termination",
				terminationCause: "expired",
			},
			() => item.item.lifetime?.lines ?? [],
		)
		.with(
			{
				trigger: "item-termination",
				terminationCause: "depleted",
			},
			() => item.item.units?.lines ?? [],
		)
		.otherwise(() => item.item.production?.lines.map((production) => production.lineUid) ?? []);
	for (const lineUid of references) {
		if (!item.item.lines.some((line) => line.uid === lineUid))
			return yield* Effect.fail(
				new LineNotFoundError({
					itemId: item.id,
					lineUid,
				}),
			);
	}
	const pool: LineExecutionDefinition[] = [];
	for (const line of readItemLineExecutionsFn({
		item: item.item,
	})) {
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
