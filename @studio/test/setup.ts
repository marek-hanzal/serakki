import type { GameWorkerTransport } from "~/game-worker/type/GameWorkerTransport";
import { vi } from "vitest";

vi.mock("~studio/image-processing/worker/NodeImageWorkerUrl", () => ({
	NodeImageWorkerUrl: new URL(
		"../.out/desktop/build/main/imageProcessing.worker.mjs",
		import.meta.url,
	),
}));

vi.mock("~studio/project-sql/worker/NodeProjectSqlWorkerUrl", () => ({
	NodeProjectSqlWorkerUrl: new URL(
		"../.out/desktop/build/main/projectSql.worker.mjs",
		import.meta.url,
	),
}));

// Product fixtures select their own Worker transport, independent of browser composition.
vi.mock("~/game-worker/context/GameWorkerTransportFx", async () => {
	const { Context, Effect } = await import("effect");
	return {
		GameWorkerTransportFx: Context.Reference("GameWorkerTransportFx", {
			defaultValue: () => (sessionId: string) =>
				Effect.try(() => {
					const worker = new Worker("serakki-engine-fixture", {
						type: "module",
						name: "Serakki Engine " + sessionId,
					});
					return {
						postMessageFn: (message, transfer) =>
							worker.postMessage(message, transfer ?? []),
						subscribeFn: (onMessageFn, onErrorFn) => {
							const messageFn = (event: MessageEvent<unknown>) =>
								onMessageFn(event.data);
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
					} satisfies GameWorkerTransport;
				}),
		}),
	};
});
if (typeof window !== "undefined") {
	Object.defineProperty(window, "scrollTo", {
		configurable: true,
		value: () => undefined,
		writable: true,
	});
}

if (typeof HTMLCanvasElement !== "undefined") {
	Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
		configurable: true,
		value: () => null,
		writable: true,
	});
}
