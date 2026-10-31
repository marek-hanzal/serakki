import { Effect, Random } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { evaluateLineFx } from "~/production-line/fx/evaluateLineFx";
import { settleActionOutcomeFx } from "~/production-action/fx/settleActionOutcomeFx";
import { attemptUnitsLineFx } from "~/production-action/fx/attemptUnitsLineFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** One pulse attempts once. Unavailable requirements or blocked settlement spend nothing. */
export const attemptItemTimerLineFx = Effect.fn("attemptItemTimerLineFx")(function* ({
	item,
	line,
	type,
	origin,
	runtime,
	randomSeed,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly type: "interval" | "lifetime";
	readonly origin: BoardLocationSchema.Type;
	readonly line: LineSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly randomSeed: string;
}) {
	return yield* Effect.gen(function* () {
		const evaluated = yield* evaluateLineFx({
			line,
			ownerItemId: item.id,
			executionUid: readItemLineUseUidFn({
				type,
				uid: line.uid,
			}),
			origin,
			runtime,
		});
		if (evaluated.plan === undefined)
			return {
				runtime,
				facts: [],
			} satisfies RuntimeFactResult;
		const applied = yield* settleActionOutcomeFx({
			input: evaluated.plan.input,
			ownerItemId: item.id,
			lineUid: line.uid,
			origin,
			outcome: line.outcome,
			runtime,
		});
		if (applied.type === "block")
			return {
				runtime,
				facts: [],
			} satisfies RuntimeFactResult;
		let draft = applied.runtime;
		const facts: EngineFact[] = [
			...applied.facts,
		];
		for (const itemId of applied.depletedItemIds) {
			const reaction = yield* attemptUnitsLineFx({
				itemId,
				runtime: draft,
				randomSeed: `${randomSeed}:units:${itemId}`,
			});
			draft = reaction.runtime;
			facts.push(...reaction.facts);
		}
		return {
			runtime: draft,
			facts,
		} satisfies RuntimeFactResult;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
		Random.withSeed(randomSeed),
	);
});
