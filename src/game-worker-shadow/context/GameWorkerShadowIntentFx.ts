import { Context } from "effect";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

/** The actual child command carries its accepted intent across the managed session boundary. */
export const GameWorkerShadowIntentFx = Context.Reference<
	GameWorkerProtocolSchema.Operation | undefined
>("GameWorkerShadowIntentFx", {
	defaultValue: () => undefined,
});
