import { Effect, Scheduler, type Scope } from "effect";

/** Keeps cooperative fiber yields on Worker message turns without changing their budget. */
export const createGameWorkerSchedulerFx = Effect.fn("createGameWorkerSchedulerFx")(
	function* (): Effect.fn.Return<Scheduler.Scheduler, never, Scope.Scope> {
		const tasks = new Map<number, () => void>();
		let nextId = 0;
		const channel = yield* Effect.acquireRelease(
			Effect.sync(() => new MessageChannel()),
			(channel) =>
				Effect.sync(() => {
					channel.port1.onmessage = null;
					channel.port1.close();
					channel.port2.close();
					tasks.clear();
				}),
		);
		channel.port1.onmessage = (event: MessageEvent<number>) => {
			const taskFn = tasks.get(event.data);
			tasks.delete(event.data);
			taskFn?.();
		};
		return new Scheduler.MixedScheduler("async", (taskFn) => {
			const id = nextId++;
			tasks.set(id, taskFn);
			channel.port2.postMessage(id);
			return () => {
				tasks.delete(id);
			};
		});
	},
);
