import { Effect } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";

export namespace settleJobRuntimeFx {
	export interface Props {
		readonly job: JobSchema.Type;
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
	if (applied.type === "block") return yield* Effect.fail(applied.error);
	return {
		runtime: applied.runtime,
		facts: [
			...(applied.effects.length === 0
				? []
				: [
						{
							type: "outcome:applied" as const,
							originItemId: context.owner.id,
							effects: applied.effects,
						},
					]),
		],
	} satisfies settleJobRuntimeFx.Result;
});
