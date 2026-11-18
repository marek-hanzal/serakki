import { Effect, Scheduler } from "effect";
import { GameWorkerPerformancePortMessage } from "~/game-performance/constant/GameWorkerPerformancePortMessage";
import { createGameWorkerSchedulerFx } from "~/game-worker/fx/createGameWorkerSchedulerFx";
import { createGameWorkerServerFx } from "~/game-worker/fx/createGameWorkerServerFx";
import { createEngineWorkerExecutionFx } from "~/engine-worker/fx/createEngineWorkerExecutionFx";
import { loadWasmGameEngineFx } from "~web/engine-worker/fx/loadWasmGameEngineFx";
import type { EnginePerformancePort } from "~/game-performance/type/EnginePerformancePort";

/** Browser sessions run the same C++ execution owner with a WebAssembly image. */
Effect.runFork(
	Effect.scoped(
		Effect.gen(function* () {
			// Acquire outside the provided context so server finalizers drain before
			// the channel closes, and its own release can use the enclosing scheduler.
			const scheduler = yield* createGameWorkerSchedulerFx();
			yield* Effect.gen(function* () {
				let performancePort: EnginePerformancePort | undefined;
				let started = false;
				const server = yield* createGameWorkerServerFx({
					createExecutionFx: createEngineWorkerExecutionFx(loadWasmGameEngineFx()),
					readPerformancePortFn: () => performancePort,
					postMessageFn: (message) => self.postMessage(message),
				});
				const receiveFn = (event: MessageEvent<unknown>) => {
					if (event.data === GameWorkerPerformancePortMessage) {
						const [port] = event.ports;
						if (!started && performancePort === undefined && event.ports.length === 1)
							performancePort = {
								postMessageFn: (value) => port.postMessage(value),
								closeFn: () => port.close(),
								subscribeFn: (onMessageFn) => {
									const receiveFn = (incoming: MessageEvent<unknown>) =>
										onMessageFn(incoming.data);
									port.addEventListener("message", receiveFn);
									port.start();
									return () => port.removeEventListener("message", receiveFn);
								},
							};
						else for (const port of event.ports) port.close();
						return;
					}
					started = true;
					server.receiveFn(event.data);
				};
				const messageErrorFn = (event: MessageEvent<unknown>) =>
					server.transportErrorFn(event.data);
				self.addEventListener("message", receiveFn);
				self.addEventListener("messageerror", messageErrorFn);
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => {
						self.removeEventListener("message", receiveFn);
						self.removeEventListener("messageerror", messageErrorFn);
						performancePort?.closeFn();
					}),
				);
				yield* Effect.never;
			}).pipe(Effect.provideService(Scheduler.Scheduler, scheduler));
		}),
	),
);
