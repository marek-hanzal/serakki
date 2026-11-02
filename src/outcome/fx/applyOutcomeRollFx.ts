import { Effect } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyOutcomeFx } from "~/outcome/fx/applyOutcomeFx";
import type { ResolvedOutcomeRoll } from "~/outcome/type/ResolvedOutcomeRoll";

export namespace applyOutcomeRollFx {
	export interface Props {
		readonly roll: ResolvedOutcomeRoll;
		readonly runtime: RuntimeSchema.Type;
		/** Live pre-settlement ownership, independent of the pinned condition snapshot. */
		readonly ownershipRuntime: RuntimeSchema.Type;
		readonly visitedInteractions?: ReadonlySet<string>;
	}
}

/** A block abandons every earlier operation in this prepared roll. */
export const applyOutcomeRollFx = Effect.fn("applyOutcomeRollFx")(function* ({
	roll,
	runtime,
	ownershipRuntime,
	visitedInteractions,
}: applyOutcomeRollFx.Props) {
	let draft = runtime;
	const effects: EngineFact.AppliedOutcome[] = [];
	let type: "success" | "noop" = "noop";
	for (const outcome of roll.outcome) {
		if (!Object.hasOwn(draft.spaceUidByInstance, roll.origin.space)) break;
		if (
			roll.spaceExecution !== undefined &&
			draft.spaceExecutionByInstance?.[roll.spaceExecution.space]?.generation !==
				roll.spaceExecution.generation
		)
			break;
		const applied = yield* applyOutcomeFx({
			outcome,
			origin: roll.placementOrigin ?? roll.origin,
			runtime: draft,
			ownershipRuntime,
			visitedInteractions,
		});
		if (applied.type === "block") return applied;
		if (applied.type === "success") type = "success";
		draft = applied.runtime;
		effects.push(...applied.effects);
	}
	return {
		type,
		runtime: draft,
		effects,
	} satisfies applyOutcomeFx.Result;
});
