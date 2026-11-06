import { Effect } from "effect";
import type { resolveOutcomeTableFx } from "./resolveOutcomeTableFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyOutcomeFx } from "./applyOutcomeFx";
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

/** Applies resolved leaves in order within the caller's unpublished attempt. */
export const applyOutcomeTableFx = Effect.fnUntraced(function* ({
	outcome: table,
	runtime,
	ownershipRuntime = runtime,
	visitedInteractions,
}: applyOutcomeTableFx.Props) {
	let draft = runtime;
	const effects: EngineFact.AppliedOutcome[] = [];

	let type: "success" | "noop" = "noop";
	for (const outcome of table.outcome) {
		if (!Object.hasOwn(draft.spaceUidByInstance, table.origin.space)) break;
		if (
			table.spaceExecution !== undefined &&
			draft.spaceExecutionByInstance?.[table.spaceExecution.space]?.generation !==
				table.spaceExecution.generation
		)
			break;
		const result = yield* applyOutcomeFx({
			outcome,
			origin: table.placementOrigin,
			runtime: draft,
			ownershipRuntime,
			visitedInteractions,
		});
		if (result.type === "block") return result;
		if (result.type === "success") type = "success";

		draft = result.runtime;
		effects.push(...result.effects);
	}
	return {
		type,
		runtime: draft,
		effects,
	} satisfies applyOutcomeFx.Result;
}, withOutcomeCascadeFx);
