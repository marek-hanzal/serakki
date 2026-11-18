import { MessageChannel } from "node:worker_threads";
import { Effect, Exit, Scope } from "effect";
import { createGameWorkerServerFx } from "~/game-worker/fx/createGameWorkerServerFx";
import { createTestEngineExecutionFx } from "~test/engine-worker/support/createTestEngineExecutionFx";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

/** The real client and server exchange structured-cloned messages; no gameplay runs through a test proxy. */
export const createGameWorkerTransportFixtureFx = Effect.fnUntraced(function* ({
	createExecutionFx = createTestEngineExecutionFx,
}: {
	readonly createExecutionFx?: GameWorkerExecution.FactoryFx;
} = {}) {
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	const runPromiseExitFn = Effect.runPromiseExitWith(context);
	const workers: TestWorker[] = [];
	const retirements = new Set<Promise<unknown>>();
	class TestWorker extends EventTarget implements Worker {
		onerror = null;
		onmessage = null;
		onmessageerror = null;
		readonly toWorker: unknown[] = [];
		readonly toHost: GameWorkerProtocolSchema.Type[] = [];
		terminated = false;
		readonly channel = new MessageChannel();
		readonly scope = runSyncFn(Scope.make());
		readonly server = runSyncFn(
			createGameWorkerServerFx({
				createExecutionFx,
				postMessageFn: (message) => {
					if (this.terminated) return;
					this.toHost.push(structuredClone(message));
					this.channel.port2.postMessage(message);
				},
			}).pipe(Scope.provide(this.scope)),
		);
		constructor(_url?: string | URL, _options?: WorkerOptions) {
			super();
			this.channel.port1.on("message", (data: unknown) =>
				this.dispatchEvent(
					new MessageEvent("message", {
						data,
					}),
				),
			);
			this.channel.port2.on("message", (data: unknown) => this.server.receiveFn(data));
			this.channel.port1.on("messageerror", (cause: unknown) =>
				this.dispatchEvent(
					new MessageEvent("messageerror", {
						data: cause,
					}),
				),
			);
			this.channel.port2.on("messageerror", (cause: unknown) =>
				this.server.transportErrorFn(cause),
			);
			workers.push(this);
		}
		postMessage(message: unknown) {
			if (this.terminated) return;
			this.toWorker.push(structuredClone(message));
			this.channel.port1.postMessage(message);
		}
		terminate() {
			if (this.terminated) return;
			this.terminated = true;
			// A lost host write must release its receipt before the server scope can join it.
			this.server.transportErrorFn(new Error("Test Worker transport terminated."));
			this.channel.port1.close();
			this.channel.port2.close();
			const retiring = runPromiseExitFn(Scope.close(this.scope, Exit.void));
			retirements.add(retiring);
			void retiring.finally(() => retirements.delete(retiring));
		}
	}
	const disposeFx = Effect.promise(async () => {
		for (const worker of workers) worker.terminate();
		await Promise.all([
			...retirements,
		]);
	});
	yield* Effect.addFinalizer(() => disposeFx);
	return {
		Worker: TestWorker,
		workers,
		disposeFx,
	};
});
