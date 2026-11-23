import { app, type ProcessMetric } from "electron";
import { Effect, Exit, Scope } from "effect";
import { TestClock } from "effect/testing";
import { expect, it, vi } from "vitest";
import { registerMemoryWatchdogFx } from "~electron/main/registerMemoryWatchdogFx";

vi.mock("electron", () => ({
	app: {
		getAppMetrics: vi.fn(),
		quit: vi.fn(),
		exit: vi.fn(),
	},
}));

const memoryMetric = (
	pid: number,
	type: ProcessMetric["type"],
	workingSetSize: number,
): ProcessMetric => ({
	pid,
	type,
	creationTime: 0,
	cpu: {
		percentCPUUsage: 0,
		idleWakeupsPerSecond: 0,
	},
	memory: {
		workingSetSize,
		peakWorkingSetSize: workingSetSize,
	},
});

it("requires consecutive aggregate memory samples and forces a stalled quit after three seconds", async () => {
	const browser = memoryMetric(101, "Browser", 3 * 1024 * 1024);
	const gpu = memoryMetric(102, "GPU", 1024 * 1024);
	const overLimit = [
		browser,
		gpu,
	];
	vi.mocked(app.getAppMetrics)
		.mockReturnValueOnce(overLimit)
		.mockReturnValueOnce([
			browser,
		])
		.mockReturnValueOnce(overLimit)
		.mockImplementationOnce(() => {
			throw new Error("Process metrics are temporarily unavailable");
		})
		.mockReturnValue(overLimit);
	const log = vi.fn();

	await Effect.runPromise(
		Effect.gen(function* () {
			const backendScope = yield* Effect.acquireRelease(Scope.make(), (scope) =>
				Scope.close(scope, Exit.void),
			);
			yield* registerMemoryWatchdogFx((record) =>
				Effect.sync(() => log(record)).pipe(Effect.andThen(Effect.never)),
			).pipe(Scope.provide(backendScope));

			yield* TestClock.adjust(10_000);
			expect(app.getAppMetrics).toHaveBeenCalledTimes(5);
			expect(app.quit).not.toHaveBeenCalled();
			expect(log).not.toHaveBeenCalled();

			yield* TestClock.adjust(2_000);
			expect(app.quit).toHaveBeenCalledOnce();
			expect(log).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({
					body: expect.stringMatching(/4194304.*\n.*\nGPU.*102.*1048576/),
				}),
			);
			expect(app.quit).toHaveBeenCalledBefore(log);
			yield* Scope.close(backendScope, Exit.void);
			yield* TestClock.adjust(2_999);
			expect(app.exit).not.toHaveBeenCalled();
			yield* TestClock.adjust(1);
			expect(app.exit).toHaveBeenCalledExactlyOnceWith(1);
			expect(app.getAppMetrics).toHaveBeenCalledTimes(6);
		}).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
	);
});
