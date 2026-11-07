import { Effect } from "effect";
import { match, P } from "ts-pattern";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";

export namespace settleJobRuntimeFx {
	export interface Props {
		/** Outcome gates retain the completion snapshot before its Job is detached. */
		readonly contextRuntime: RuntimeSchema.Type;
		readonly owner: RuntimeItemSchema.Type;
		readonly lineOutcome?: OutcomePlanSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
	export interface Result {
		readonly facts: readonly EngineFact[];
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Applies completed output without rechecking or refunding paid inputs. */
export const settleJobRuntimeFx = Effect.fnUntraced(function* (context: settleJobRuntimeFx.Props) {
	const origin = context.owner.location;
	const outcome =
		context.lineOutcome === undefined
			? {
					origin,
					placementOrigin: origin,
					outcome: [],
				}
			: yield* resolveOutcomeTableFx({
					definitions: context.owner.item,
					ownerItemId: context.owner.id,
					subject: context.owner,
					origin,
					contextRuntime: context.contextRuntime,
					outcome: context.lineOutcome,
				});
	const applied = yield* applyOutcomeTableFx({
		outcome,
		runtime: context.runtime,
	});
	return yield* match(applied)
		.with(
			{
				type: "block",
			},
			({ error }) => Effect.fail(error),
		)
		.with(
			{
				type: P.union("success", "noop"),
			},
			({ runtime, effects }) =>
				Effect.succeed({
					runtime,
					facts: [
						...(effects.length === 0
							? []
							: [
									{
										type: "outcome:applied" as const,
										originItemId: context.owner.id,
										effects,
									},
								]),
					],
				} satisfies settleJobRuntimeFx.Result),
		)
		.exhaustive();
});
