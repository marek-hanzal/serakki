import { Effect, Scheduler } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createGameWorkerSchedulerFx } from "~/game-worker/fx/createGameWorkerSchedulerFx";

describe("Worker scheduler lifetime", () => {
	it("cancels an exact queued turn and keeps the channel alive through finalizer drain", async () => {
		const channel = new MessageChannel();
		const closeReceiving = vi.spyOn(channel.port1, "close");
		const closeSending = vi.spyOn(channel.port2, "close");
		vi.stubGlobal(
			"MessageChannel",
			vi.fn(function () {
				return channel;
			}),
		);
		const calls: string[] = [];
		let drained = false;

		try {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const scheduler = yield* createGameWorkerSchedulerFx();
						yield* Effect.gen(function* () {
							yield* Effect.addFinalizer(() =>
								Effect.yieldNow.pipe(
									Effect.andThen(
										Effect.sync(() => {
											expect(closeReceiving).not.toHaveBeenCalled();
											expect(closeSending).not.toHaveBeenCalled();
											drained = true;
										}),
									),
								),
							);
							yield* Effect.promise(
								() =>
									new Promise<void>((resolve) => {
										const continuation = scheduler.makeDispatcher();
										const observer = scheduler.makeDispatcher();
										continuation.scheduleTask(() => calls.push("flushed"), 0);
										continuation.flush();
										observer.scheduleTask(() => calls.push("other"), 0);
										continuation.scheduleTask(() => {
											calls.push("continued");
											resolve();
										}, 0);
									}),
							);
						}).pipe(Effect.provideService(Scheduler.Scheduler, scheduler));
					}),
				),
			);
			expect(calls).toEqual([
				"flushed",
				"other",
				"continued",
			]);
			expect(drained).toBe(true);
			expect(closeReceiving).toHaveBeenCalledOnce();
			expect(closeSending).toHaveBeenCalledOnce();
			expect(channel.port1.onmessage).toBeNull();
		} finally {
			channel.port1.close();
			channel.port2.close();
		}
	});
});
