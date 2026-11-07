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

export namespace attemptOutcomePlanFx {
	export interface Result extends RuntimeFactResult {
		readonly type: "success" | "noop" | "unavailable" | "block";
	}
}

/** One pinned immediate attempt; a blocked tail discards every applied sibling. */
export const attemptOutcomePlanFx = Effect.fnUntraced(
	function* ({
		definitions,
		subject,
		origin,
		outcome,
		available,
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
		if (
			available !== undefined &&
			!(yield* evaluateConditionGateFx({
				explain: false,
				definitions,
				origin,
				conditionUid: available,
				runtime,
				subjectItemId: subject.id,
				contextRuntime: runtime,
				subject,
			})).active
		)
			return {
				type: "unavailable",
				runtime,
				facts: [],
			} satisfies attemptOutcomePlanFx.Result;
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
				type: "block",
				runtime,
				facts: [],
			} satisfies attemptOutcomePlanFx.Result;
		}
		return {
			type: applied.type,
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
		} satisfies attemptOutcomePlanFx.Result;
	},
	(program, { runtime, randomSeed }) =>
		program.pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
			Random.withSeed(randomSeed),
		),
);
