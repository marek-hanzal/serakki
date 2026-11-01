import { Effect } from "effect";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { SpaceExecutionStateSchema } from "~/space/schema/SpaceExecutionStateSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { createReactionStatesFn } from "~/reaction/fn/createReactionStatesFn";

/** Only initialization/reset mints a generation; hydration restores the receipt unchanged. */
export const createSpaceExecutionStateFx = Effect.fn("createSpaceExecutionStateFx")(function* (
	definition: SpaceSchema.Type,
) {
	if (
		definition.interval === undefined &&
		definition.lifetime === undefined &&
		!definition.reactions?.length
	)
		return undefined;
	return {
		generation: `runtime:space-execution:${yield* (yield* RuntimeIdentityFx)}`,
		schedule:
			definition.interval === undefined && definition.lifetime === undefined
				? undefined
				: {
						remainingDurationMs: definition.lifetime?.durationMs,
						remainingIntervalMs: definition.interval?.intervalMs,
						pulseSequence: 0,
					},
		reactions: createReactionStatesFn(definition.reactions ?? []),
		reactionSequence: 0,
	} satisfies SpaceExecutionStateSchema.Type;
});
