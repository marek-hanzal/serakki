import { Effect, Random } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { evaluateLineFx } from "~/production-line/fx/evaluateLineFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** One pulse attempts once. Unavailable requirements or blocked settlement change nothing. */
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
			definitions: item.item,
			line,
			ownerItemId: item.id,
			executionUid: readItemLineUseUidFn({
				type,
				uid: line.uid,
			}),
			origin,
			runtime,
		});
		if (evaluated.plan === undefined || line.outcome === undefined)
			return {
				runtime,
				facts: [],
			} satisfies RuntimeFactResult;
		const resolved = yield* resolveOutcomeTableFx({
			definitions: item.item,
			ownerItemId: item.id,
			lineUid: line.uid,
			origin,
			contextRuntime: runtime,
			outcome: line.outcome,
		});
		const applied = yield* applyOutcomeTableFx({
			outcome: resolved,
			runtime,
		});
		if (applied.type === "block")
			return {
				runtime,
				facts: [],
			} satisfies RuntimeFactResult;
		return {
			runtime: applied.runtime,
			facts:
				applied.effects.length === 0
					? []
					: [
							{
								type: "outcome:applied",
								originItemId: item.id,
								effects: applied.effects,
							} satisfies EngineFact,
						],
		} satisfies RuntimeFactResult;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
		// Selection uses its own seeded draw; Outcomes must not restart that same stream.
		Random.withSeed(
			JSON.stringify([
				"timer-outcome",
				randomSeed,
			]),
		),
	);
});
