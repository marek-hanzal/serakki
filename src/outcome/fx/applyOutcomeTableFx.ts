import { Effect } from "effect";
import type { resolveOutcomeTableFx } from "./resolveOutcomeTableFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { planBestEffortDropPlacementFx } from "~/item-placement/fx/planBestEffortDropPlacementFx";
import { applyOutcomeRollFx } from "./applyOutcomeRollFx";
import type { applyOutcomeFx } from "./applyOutcomeFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { withOutcomeCascadeFx } from "./withOutcomeCascadeFx";

export namespace applyOutcomeTableFx {
	export interface Props {
		readonly outcome: resolveOutcomeTableFx.Result;
		readonly runtime: RuntimeSchema.Type;
		/** Live pre-settlement ownership, independent of the pinned condition snapshot. */
		readonly ownershipRuntime?: RuntimeSchema.Type;
		readonly overflow?: "discard";
		readonly visitedMerges?: ReadonlySet<string>;
	}
}

/** Applies resolved rolls in authored order without publishing a partial operation. */
export const applyOutcomeTableFx = Effect.fn("applyOutcomeTableFx")(function* ({
	outcome,
	runtime,
	ownershipRuntime = runtime,
	overflow,
	visitedMerges,
}: applyOutcomeTableFx.Props) {
	let draft = runtime;
	const effects: EngineFact.AppliedOutcome[] = [];
	const discarded: planBestEffortDropPlacementFx.Discarded[] = [];
	let type: "success" | "noop" = "noop";
	for (const roll of outcome.roll) {
		const result = yield* applyOutcomeRollFx({
			roll,
			runtime: draft,
			ownershipRuntime,
			overflow,
			visitedMerges,
		});
		if (result.type === "block") return result;
		if (result.type === "success") type = "success";
		draft = result.runtime;
		effects.push(...result.effects);
		discarded.push(...result.discarded);
	}
	return {
		type,
		runtime: draft,
		effects,
		discarded,
	} satisfies applyOutcomeFx.Result;
}, withOutcomeCascadeFx);
