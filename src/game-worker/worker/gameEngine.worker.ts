import { Effect } from "effect";
import { createGameWorkerServerFx } from "~/game-worker/fx/createGameWorkerServerFx";

/** Web and Desktop load this same module; only the host save capability differs. */
Effect.runFork(
	Effect.scoped(
		Effect.gen(function* () {
			const server = yield* createGameWorkerServerFx({
				postMessageFn: (message) => self.postMessage(message),
			});
			const receiveFn = (event: MessageEvent<unknown>) => server.receiveFn(event.data);
			const messageErrorFn = (event: MessageEvent<unknown>) =>
				server.transportErrorFn(event.data);
			self.addEventListener("message", receiveFn);
			self.addEventListener("messageerror", messageErrorFn);
			yield* Effect.addFinalizer(() =>
				Effect.sync(() => {
					self.removeEventListener("message", receiveFn);
					self.removeEventListener("messageerror", messageErrorFn);
				}),
			);
			yield* Effect.never;
		}),
	),
);
