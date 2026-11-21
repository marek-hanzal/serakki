import { Effect, Scheduler } from "effect";
import { createGameWorkerSchedulerFx } from "~/game-worker/fx/createGameWorkerSchedulerFx";
import { createGameWorkerServerFx } from "~/game-worker/fx/createGameWorkerServerFx";
import { createEngineWorkerExecutionFx } from "~/engine-worker/fx/createEngineWorkerExecutionFx";
import { loadWasmGameEngineFx } from "~web/engine-worker/fx/loadWasmGameEngineFx";

/** Browser sessions run the same C++ execution owner with a WebAssembly image. */
Effect.runFork(
	Effect.scoped(
		Effect.gen(function* () {
			// Acquire outside the provided context so server finalizers drain before
			// the channel closes, and its own release can use the enclosing scheduler.
			const scheduler = yield* createGameWorkerSchedulerFx();
			yield* Effect.gen(function* () {
				const server = yield* createGameWorkerServerFx({
					createExecutionFx: createEngineWorkerExecutionFx(loadWasmGameEngineFx()),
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
			}).pipe(Effect.provideService(Scheduler.Scheduler, scheduler));
		}),
	),
);
