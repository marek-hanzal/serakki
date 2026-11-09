import { Context } from "effect";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";

export const ObserveSimulationAdvance = Context.Reference<
	((transition: CommittedTransitionSchema.Type, durationMs: number) => void) | undefined
>("ObserveSimulationAdvance", {
	defaultValue: () => undefined,
});
