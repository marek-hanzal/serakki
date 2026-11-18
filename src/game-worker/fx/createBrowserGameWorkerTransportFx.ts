import { Effect } from "effect";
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
	return {
		postMessageFn: (message, transfer) => worker.postMessage(message, transfer ?? []),
		subscribeFn: (onMessageFn, onErrorFn) => {
			const messageFn = (event: MessageEvent<unknown>) => onMessageFn(event.data);
			const errorFn = (event: ErrorEvent) =>
				onErrorFn(new Error(event.message || "Engine Worker failed."));
			const messageErrorFn = () =>
				onErrorFn({
					code: "invalid-message",
					message: "Engine message could not be cloned.",
				});
			worker.addEventListener("message", messageFn);
			worker.addEventListener("error", errorFn);
			worker.addEventListener("messageerror", messageErrorFn);
			return () => {
				worker.removeEventListener("message", messageFn);
				worker.removeEventListener("error", errorFn);
				worker.removeEventListener("messageerror", messageErrorFn);
			};
		},
		terminateFn: () => worker.terminate(),
	};
});
