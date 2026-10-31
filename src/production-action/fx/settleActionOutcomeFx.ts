import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { applyOutcomeFx } from "~/outcome/fx/applyOutcomeFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { settleActionUnitValuesFx } from "~/production-action/fx/settleActionUnitValuesFx";
import type { InputRun } from "~/production-input/type/InputRun";

export namespace settleActionOutcomeFx {
	export interface Props {
		readonly input: readonly InputRun.Plan[];
		readonly ownerItemId: IdSchema.Type;
		readonly lineUid: IdSchema.Type;
		readonly origin: BoardLocationSchema.Type;
		readonly outcome?: OutcomeTableSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}

	export type Result =
		| {
				readonly type: "block";
				readonly error: applyOutcomeFx.Block;
		  }
		| {
				readonly type: "success" | "noop";
				readonly runtime: RuntimeSchema.Type;
				readonly facts: readonly EngineFact[];
				readonly depletedItemIds: readonly IdSchema.Type[];
		  };
}

/** Pays the Unit portion of prepared inputs and applies output against one entry snapshot.
 * Material ownership remains with the caller.
 * A block exposes no candidate or spent facts; the caller owns any later zero reactions. */
export const settleActionOutcomeFx = Effect.fn("settleActionOutcomeFx")(function* ({
	input,
	ownerItemId,
	lineUid,
	origin,
	outcome,
	runtime,
}: settleActionOutcomeFx.Props) {
	return yield* Effect.gen(function* () {
		const spent = yield* settleActionUnitValuesFx({
			units: input.flatMap((plan) =>
				plan.units === undefined
					? []
					: [
							plan.units,
						],
			),
			runtime,
		});
		const resolved =
			outcome === undefined
				? {
						roll: [],
					}
				: yield* resolveOutcomeTableFx({
						ownerItemId,
						lineUid,
						origin,
						contextRuntime: runtime,
						outcome,
					});
		const applied = yield* applyOutcomeTableFx({
			outcome: resolved,
			runtime: spent.runtime,
			ownershipRuntime: runtime,
		});
		if (applied.type === "block") return applied;
		return {
			// Empty or no-op output still succeeds when this action paid Unit values.
			type: spent.facts.length > 0 ? "success" : applied.type,
			runtime: applied.runtime,
			facts: [
				...spent.facts,
				...(applied.effects.length === 0
					? []
					: [
							{
								type: "outcome:applied" as const,
								originItemId: ownerItemId,
								effects: applied.effects,
							},
						]),
			],
			depletedItemIds: spent.depletedItemIds,
		} satisfies settleActionOutcomeFx.Result;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
