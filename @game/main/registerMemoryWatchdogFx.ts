import { app } from "electron";
import { Effect } from "effect";
import type { DiagnosticLog } from "~/diagnostics/service/DiagnosticLog";

const MEMORY_LIMIT_KIB = 4 * 1024 * 1024;

/**
 * Protects the host from sustained memory growth across Electron's own processes: two consecutive
 * samples at or above the combined limit request quit, with a forced exit as the terminal deadline.
 */
export const registerMemoryWatchdogFx = Effect.fn("registerMemoryWatchdogFx")(function* (
	writeApplicationFx: DiagnosticLog["writeApplicationFx"],
) {
	yield* Effect.forkScoped(
		Effect.gen(function* () {
			let previousOverLimit = false;
			while (true) {
				yield* Effect.sleep("2 seconds");
				const metrics = yield* Effect.try(() => app.getAppMetrics()).pipe(
					Effect.orElseSucceed(() => []),
				);
				const processes = metrics.map(({ pid, type, memory }) => ({
					pid,
					type,
					kib: memory.privateBytes ?? memory.workingSetSize,
				}));
				const totalKiB = processes.reduce((total, process) => total + process.kib, 0);
				const overLimit = Number.isFinite(totalKiB) && totalKiB >= MEMORY_LIMIT_KIB;
				if (!previousOverLimit || !overLimit) {
					previousOverLimit = overLimit;
					continue;
				}

				const record = {
					level: "error" as const,
					message: "Electron memory limit exceeded",
					body: [
						`Total: ${totalKiB} KiB (limit ${MEMORY_LIMIT_KIB} KiB).`,
						...processes.map(({ pid, type, kib }) => `${type} PID ${pid}: ${kib} KiB`),
					].join("\n"),
				};
				// The terminal deadline outlives the backend Scope that ordinary quit closes.
				yield* Effect.forkDetach(
					Effect.sleep("3 seconds").pipe(Effect.andThen(Effect.sync(() => app.exit(1)))),
					{
						startImmediately: true,
					},
				);
				yield* Effect.forkScoped(Effect.suspend(() => writeApplicationFx(record)));
				yield* Effect.sync(() => app.quit());
				return;
			}
		}),
		{
			startImmediately: true,
		},
	);
});
