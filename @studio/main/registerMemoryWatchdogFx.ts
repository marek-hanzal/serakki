import { Effect } from "effect";
import { app } from "electron";
import type { StudioDiagnosticLog } from "~studio/application-diagnostics/service/StudioDiagnosticLog";

const MEMORY_LIMIT_KIB = 4 * 1024 * 1024;
const SAMPLES_PER_REPORT = 30;

/**
 * Protects the host from sustained memory growth across Electron's own processes: two consecutive
 * samples at or above the combined limit request quit, with a forced exit as the terminal deadline.
 */
export const registerMemoryWatchdogFx = Effect.fn("registerMemoryWatchdogFx")(function* (
	writeApplicationFx: StudioDiagnosticLog["writeApplicationFx"],
	writeMemorySampleFx: StudioDiagnosticLog["writeFx"],
) {
	yield* Effect.forkScoped(
		Effect.gen(function* () {
			let previousOverLimit = false;
			let samplesUntilReport = 1;
			let peakTotalKiB = 0;
			while (true) {
				yield* Effect.sleep("2 seconds");
				const metrics = yield* Effect.try(() => app.getAppMetrics()).pipe(
					Effect.orElseSucceed(() => []),
				);
				const processes = metrics.map(({ pid, type, memory }) => ({
					pid,
					type,
					kib: memory.privateBytes ?? memory.workingSetSize,
					basis: memory.privateBytes === undefined ? "working-set" : "private-bytes",
				}));
				const totalKiB = processes.reduce((total, process) => total + process.kib, 0);
				const overLimit = Number.isFinite(totalKiB) && totalKiB >= MEMORY_LIMIT_KIB;
				if (!previousOverLimit || !overLimit) {
					previousOverLimit = overLimit;
					if (processes.length === 0 || !Number.isFinite(totalKiB)) continue;
					peakTotalKiB = Math.max(peakTotalKiB, totalKiB);
					if (--samplesUntilReport === 0) {
						const { heapUsed, external, arrayBuffers } = process.memoryUsage();
						yield* writeMemorySampleFx({
							category: [
								"application",
								"memory",
							],
							event: "electron-memory-sample",
							level: "info",
							data: {
								totalKiB,
								peakTotalKiB,
								limitKiB: MEMORY_LIMIT_KIB,
								processCount: processes.length,
								processes: processes.slice(0, 32),
								mainHeapUsedBytes: heapUsed,
								mainExternalBytes: external,
								mainArrayBufferBytes: arrayBuffers,
							},
						}).pipe(Effect.ignore);
						samplesUntilReport = SAMPLES_PER_REPORT;
						peakTotalKiB = 0;
					}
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
