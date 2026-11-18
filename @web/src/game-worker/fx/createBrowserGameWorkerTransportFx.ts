import { Effect } from "effect";
import { bindMessageWorkerTransportFn } from "~/game-worker/fn/bindMessageWorkerTransportFn";
import type { GameWorkerTransport } from "~/game-worker/type/GameWorkerTransport";

/** Browser hosts run the C++ WebAssembly image in one dedicated Worker. */
export const createBrowserGameWorkerTransportFx: GameWorkerTransport.FactoryFx = Effect.fn(
	"createBrowserGameWorkerTransportFx",
)(function* (sessionId) {
	const worker = yield* Effect.try(
		() =>
			new Worker(new URL("../worker/gameEngine.worker.ts", import.meta.url), {
				type: "module",
				name: "Serakki Engine " + sessionId,
			}),
	);
	return bindMessageWorkerTransportFn(worker);
});
