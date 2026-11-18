import { Effect } from "effect";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { normalizeGameWorkerErrorFn } from "~/game-worker/fn/normalizeGameWorkerErrorFn";

/** UI Effect adapter owns interruption; the request and its transport contract remain ordinary values. */
export const requestGameWorkerFx = <Operation extends GameWorkerProtocolSchema.Operation>({
	game,
	request,
}: {
	readonly game: Pick<GameWorkerClient, "requestFn">;
	readonly request: Operation;
}) =>
	Effect.tryPromise({
		try: (signal) => game.requestFn(request, signal),
		catch: (cause) => normalizeGameWorkerErrorFn(cause),
	});
