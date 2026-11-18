import { Context, type Effect } from "effect";
import type { GameWorkerTransport } from "~/game-worker/type/GameWorkerTransport";

export const GameWorkerPerformancePort = Context.Reference<
	((transport: GameWorkerTransport) => Effect.Effect<void>) | undefined
>("GameWorkerPerformancePort", {
	defaultValue: () => undefined,
});
