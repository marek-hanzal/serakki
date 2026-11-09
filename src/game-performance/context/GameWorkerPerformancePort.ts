import { Context, type Effect } from "effect";

export const GameWorkerPerformancePort = Context.Reference<
	((worker: Worker) => Effect.Effect<void>) | undefined
>("GameWorkerPerformancePort", {
	defaultValue: () => undefined,
});
