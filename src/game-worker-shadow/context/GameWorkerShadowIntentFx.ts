import { Context } from "effect";
import type { GameWorkerShadowIntent } from "~/game-worker-shadow/type/GameWorkerShadowIntent";

/** The actual child command carries its accepted intent across the managed session boundary. */
export const GameWorkerShadowIntentFx = Context.Reference<GameWorkerShadowIntent | undefined>(
	"GameWorkerShadowIntentFx",
	{
		defaultValue: () => undefined,
	},
);
