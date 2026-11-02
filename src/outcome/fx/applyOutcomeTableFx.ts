import { discardChangedMoveSelectionFx } from "~/item-move/fx/discardChangedMoveSelectionFx";
import { Effect } from "effect";
import type { resolveOutcomeTableFx } from "./resolveOutcomeTableFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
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
		readonly visitedInteractions?: ReadonlySet<string>;
	}
}

/** Applies resolved rolls in authored order without publishing a partial operation. */
export const applyOutcomeTableFx = Effect.fn("applyOutcomeTableFx")(function* ({
	outcome,
	runtime,
	ownershipRuntime = runtime,
	visitedInteractions,
}: applyOutcomeTableFx.Props) {
	let draft = runtime;
	const effects: EngineFact.AppliedOutcome[] = [];
	const moveSelectionChanges: string[] = [];
	let type: "success" | "noop" = "noop";
	for (const roll of outcome.roll) {
		const result = yield* applyOutcomeRollFx({
			roll,
			runtime: draft,
			ownershipRuntime,
			visitedInteractions,
		});
		if (result.type === "block")
			return {
				...result,
				error: yield* discardChangedMoveSelectionFx(result.error, moveSelectionChanges),
			};
		if (result.type === "success") type = "success";
		moveSelectionChanges.push(...(result.moveSelectionChanges ?? []));
		draft = result.runtime;
		effects.push(...result.effects);
	}
	return {
		type,
		moveSelectionChanges,
		runtime: draft,
		effects,
	} satisfies applyOutcomeFx.Result;
}, withOutcomeCascadeFx);
