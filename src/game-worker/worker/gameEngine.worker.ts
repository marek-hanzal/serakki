import { Effect, Scheduler } from "effect";
import { GameWorkerPerformancePortMessage } from "~/game-performance/constant/GameWorkerPerformancePortMessage";
import { createGameWorkerSchedulerFx } from "~/game-worker/fx/createGameWorkerSchedulerFx";
import { createGameWorkerServerFx } from "~/game-worker/fx/createGameWorkerServerFx";
import { RustShadowPortMessage } from "~/game-worker-shadow/constant/RustShadowPortMessage";
import { createNativeRustShadowTransportFx } from "~/game-worker-shadow/fx/createNativeRustShadowTransportFx";
import type { RustShadowTransport } from "~/game-worker-shadow/type/RustShadowTransport";

/** The canonical TS server always runs in this Worker. Desktop can attach private ports. */
Effect.runFork(
	Effect.scoped(
		Effect.gen(function* () {
			// Acquire outside the provided context so server finalizers drain before
			// the channel closes, and its own release can use the enclosing scheduler.
			const scheduler = yield* createGameWorkerSchedulerFx();
			yield* Effect.gen(function* () {
				const runSyncFn = Effect.runSyncWith(yield* Effect.context<never>());
				let shadow: RustShadowTransport | undefined;
				let performancePort: MessagePort | undefined;
				let started = false;
				const server = yield* createGameWorkerServerFx({
					readRustShadowTransportFn: () => shadow,
					readPerformancePortFn: () => performancePort,
					postMessageFn: (message) => self.postMessage(message),
				});
				const receiveFn = (event: MessageEvent<unknown>) => {
					if (event.data === GameWorkerPerformancePortMessage) {
						const [port] = event.ports;
						if (!started && performancePort === undefined && event.ports.length === 1)
							performancePort = port;
						else for (const port of event.ports) port.close();
						return;
					}
					if (event.data === RustShadowPortMessage) {
						const [port, lifetime] = event.ports;
						if (!started && shadow === undefined && event.ports.length === 2) {
							shadow = runSyncFn(createNativeRustShadowTransportFx(port, lifetime));
						} else {
							for (const port of event.ports) port.close();
						}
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
						shadow?.closeFn();
						performancePort?.close();
					}),
				);
				yield* Effect.never;
			}).pipe(Effect.provideService(Scheduler.Scheduler, scheduler));
		}),
	),
);
