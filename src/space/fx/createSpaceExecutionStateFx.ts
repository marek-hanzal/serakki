import { Effect } from "effect";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { SpaceExecutionStateSchema } from "~/space/schema/SpaceExecutionStateSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

/** Only initialization/reset mints a generation; hydration restores the receipt unchanged. */
export const createSpaceExecutionStateFx = Effect.fnUntraced(function* (
	definition: SpaceSchema.Type,
) {
	if (definition.interval === undefined) return undefined;
	return {
		generation: `runtime:space-execution:${yield* (yield* RuntimeIdentityFx)}`,
		schedule: !definition.interval?.length
			? undefined
			: Object.fromEntries(
					definition.interval.map((timer) => [
						timer.uid,
						{
							remainingMs: timer.intervalMs,
							pulseSequence: 0,
						},
					]),
				),
	} satisfies SpaceExecutionStateSchema.Type;
});
