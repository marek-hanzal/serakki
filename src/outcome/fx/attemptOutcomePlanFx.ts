import { isItemAvailableFn } from "~/game-runtime/fn/isItemAvailableFn";
import { Effect, Random } from "effect";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { applyOutcomeTableFx } from "./applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "./resolveOutcomeTableFx";

/** One pinned attempt; admission precedes RNG construction, and a blocked tail discards every sibling. */
export const attemptOutcomePlanFx = Effect.fnUntraced(
	function* ({
		definitions,
		subject,
		origin,
		outcome,
		runtime,
	}: {
		readonly definitions: ConditionDefinitions;
		readonly origin: BoardLocationSchema.Type;
		readonly outcome: OutcomePlanSchema.Type;
		readonly available?: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly randomSeed: string;
		readonly subject: RuntimeItemSchema.Type;
	}) {
		if (!isItemAvailableFn(subject))
			return {
				runtime,
				facts: [],
			} satisfies RuntimeFactResult;
		const resolved = yield* resolveOutcomeTableFx({
			definitions,
			ownerItemId: subject.id,
			subject,
			origin,
			contextRuntime: runtime,
			outcome,
		});
		const applied = yield* applyOutcomeTableFx({
			outcome: resolved,
			runtime,
		});
		if (applied.type === "block") {
			return {
				runtime,
				facts: [],
			} satisfies RuntimeFactResult;
		}
		return {
			runtime: applied.runtime,
			facts:
				applied.effects.length === 0
					? []
					: [
							{
								type: "outcome:applied",
								originItemId: subject.id,
								effects: applied.effects,
							},
						],
		} satisfies RuntimeFactResult;
	},
	(program, { runtime, randomSeed, available, definitions, origin, subject }) => {
		const seeded = program.pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
			Random.withSeed(randomSeed),
		);
		if (available === undefined) return seeded;
		// The gate owns its pinned Runtime scope; admitted work keeps the original seeded scope.
		return Effect.flatMap(
			evaluateConditionGateFx({
				explain: false,
				definitions,
				origin,
				conditionUid: available,
				runtime,
				subjectItemId: subject.id,
				contextRuntime: runtime,
				subject,
			}),
			({ active }) =>
				active
					? seeded
					: Effect.succeed<RuntimeFactResult>({
							runtime,
							facts: [],
						} satisfies RuntimeFactResult),
		);
	},
);
