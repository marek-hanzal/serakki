import { Effect, Scheduler } from "effect";
import type { MessageEvent as UtilityMessageEvent } from "electron";
import { createGameWorkerSchedulerFx } from "~/game-worker/fx/createGameWorkerSchedulerFx";
import { createGameWorkerServerFx } from "~/game-worker/fx/createGameWorkerServerFx";
import { createEngineWorkerExecutionFx } from "~/engine-worker/fx/createEngineWorkerExecutionFx";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";

/** Main supplies a fixed addon and one private renderer port before any session request. */
Effect.runFork(
	Effect.scoped(
		Effect.gen(function* () {
			const bootstrap = yield* Effect.callback<UtilityMessageEvent>((resumeFn) => {
				const receiveFn = (event: UtilityMessageEvent) => resumeFn(Effect.succeed(event));
				process.parentPort.once("message", receiveFn);
				return Effect.sync(() => process.parentPort.removeListener("message", receiveFn));
			});
			const data: unknown = bootstrap.data;
			const [port] = bootstrap.ports;
			if (
				// biome-ignore lint/plugin/review-long-condition: One port and a string addon path are admitted together before the engine process can create any engine execution.
				bootstrap.ports.length !== 1 ||
				typeof data !== "object" ||
				data === null ||
				!("addon" in data) ||
				typeof data.addon !== "string"
			)
				throw new Error("Invalid engine process bootstrap.");
			const addon = data.addon;
			const scheduler = yield* createGameWorkerSchedulerFx();
			yield* Effect.gen(function* () {
				const server = yield* createGameWorkerServerFx({
					createExecutionFx: createEngineWorkerExecutionFx(loadNativeGameEngineFx(addon)),
					postMessageFn: (message) => port.postMessage(message),
				});
				const receiveFn = (event: UtilityMessageEvent) => server.receiveFn(event.data);
				const closeFx = Effect.callback<void>((resumeFn) => {
					const closeFn = () => {
						server.transportErrorFn(new Error("Engine host port closed."));
						resumeFn(Effect.void);
					};
					port.once("close", closeFn);
					return Effect.sync(() => port.removeListener("close", closeFn));
				});
				yield* Effect.acquireRelease(
					Effect.sync(() => {
						port.on("message", receiveFn);
						port.start();
					}),
					() =>
						Effect.sync(() => {
							port.removeListener("message", receiveFn);
							port.close();
						}),
				);
				process.parentPort.postMessage("ready");
				yield* closeFx;
			}).pipe(Effect.provideService(Scheduler.Scheduler, scheduler));
		}),
	).pipe(
		Effect.catchCause((cause) =>
			Effect.sync(() => {
				console.error(cause);
				process.exitCode = 1;
			}),
		),
	),
);
