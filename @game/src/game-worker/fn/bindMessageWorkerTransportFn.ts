import type { GameWorkerTransport } from "~/game-worker/type/GameWorkerTransport";

export const bindMessageWorkerTransportFn = (worker: Worker): GameWorkerTransport => ({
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
});
