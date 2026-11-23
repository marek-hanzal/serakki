import { Effect, FiberHandle, Semaphore } from "effect";
import { type BackendConnection } from "~/client/service/BackendConnection";
import { type ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { type DiagnosticBatchSchema } from "~/diagnostics/schema/DiagnosticBatchSchema";
import { diagnosticBatchByteLimit } from "~/diagnostics/constant/diagnosticBatchByteLimit";
import { diagnosticBatchRecordLimit } from "~/diagnostics/constant/diagnosticBatchRecordLimit";
import { diagnosticRecordLengthLimit } from "~/diagnostics/constant/diagnosticRecordLengthLimit";
import type { DiagnosticRecordSchema } from "~/diagnostics/schema/DiagnosticRecordSchema";
interface PendingRecord {
	readonly value: DiagnosticBatchSchema.Type["records"][number];
	readonly bytes: number;
}
/** An oversized record becomes its identity plus a marker, so the server never rejects its whole batch. */
const boundDiagnosticRecordFn = (
	record: DiagnosticRecordSchema.Type,
): DiagnosticRecordSchema.Type =>
	JSON.stringify(record).length <= diagnosticRecordLengthLimit
		? record
		: {
				level: record.level,
				category: record.category,
				event: record.event,
				...(record.sessionId === undefined
					? {}
					: {
							sessionId: record.sessionId,
						}),
				data: {
					truncated: "Diagnostic record exceeded 64 KiB.",
				},
			};

export namespace createHttpApplicationDiagnosticsFx {
	/** Each desktop app's own diagnostics batch server function over its loopback backend. */
	export type DiagnosticsBatchFn = (options: {
		readonly fetch: BackendConnection["fetchFn"];
		readonly signal: AbortSignal;
		readonly data: DiagnosticBatchSchema.Type;
	}) => Promise<unknown>;
}

/** One explicit writer coalesces flush requests; the periodic sender shares its write lock. */
export const createHttpApplicationDiagnosticsFx = Effect.fn("createHttpApplicationDiagnosticsFx")(
	function* (
		connection: BackendConnection,
		diagnosticsBatchFn: createHttpApplicationDiagnosticsFx.DiagnosticsBatchFn,
	) {
		const writes = yield* Semaphore.make(1);
		const explicitWriter = yield* FiberHandle.make<void, never>();
		const encoder = new TextEncoder();
		const emptyBytes = encoder.encode(
			JSON.stringify({
				records: [],
			}),
		).byteLength;
		let pending: PendingRecord[] = [];
		let pendingBytes = emptyBytes;
		let flushRequested = false;
		let warned = false;
		const reportFailureFx = (cause: unknown) =>
			Effect.sync(() => {
				if (warned) return;
				warned = true;
				console.warn("Serakki diagnostic batches are unavailable.", cause);
			});
		const appendFx = (readValueFn: () => PendingRecord["value"]) =>
			Effect.try({
				try: () => {
					const snapshot = structuredClone(readValueFn());
					const bytes = encoder.encode(JSON.stringify(snapshot)).byteLength;
					if (emptyBytes + bytes > diagnosticBatchByteLimit) return;
					pendingBytes += bytes + (pending.length === 0 ? 0 : 1);
					pending.push({
						value: snapshot,
						bytes,
					});
					while (
						pending.length > diagnosticBatchRecordLimit ||
						pendingBytes > diagnosticBatchByteLimit
					) {
						const discarded = pending.shift();
						if (discarded !== undefined)
							pendingBytes -= discarded.bytes + (pending.length === 0 ? 0 : 1);
					}
				},
				catch: (cause) => cause,
			}).pipe(Effect.catch(reportFailureFx));
		const flushFx = writes.withPermits(1)(
			Effect.suspend(() => {
				if (pending.length === 0) return Effect.void;
				const records = pending.map((entry) => entry.value);
				// A submitted batch is retired before I/O; failures never replay it or absorb newer records.
				pending = [];
				pendingBytes = emptyBytes;
				return connection.readyFx.pipe(
					Effect.andThen(
						Effect.tryPromise({
							try: async (signal) => {
								await diagnosticsBatchFn({
									fetch: connection.fetchFn,
									signal,
									data: {
										records,
									},
								});
							},
							catch: (cause) => cause,
						}),
					),
					Effect.catch(reportFailureFx),
				);
			}),
		);
		const flushInScopeFx = Effect.gen(function* () {
			flushRequested = true;
			yield* FiberHandle.run(
				explicitWriter,
				Effect.gen(function* () {
					while (flushRequested) {
						flushRequested = false;
						yield* flushFx;
					}
				}),
				{
					onlyIfMissing: true,
					startImmediately: true,
				},
			);
		});
		// The next interval follows this flush's settlement even if an explicit burst continues.
		yield* Effect.sleep("5 minutes").pipe(
			Effect.andThen(flushFx),
			Effect.forever,
			Effect.forkScoped,
		);
		return {
			writeApplicationLogFx: (record) =>
				appendFx(() => ({
					type: "application",
					record,
				})).pipe(Effect.andThen(record.level === "fatal" ? flushInScopeFx : Effect.void)),
			writeDiagnosticRecordFx: (record) =>
				appendFx(() => ({
					type: "diagnostic",
					record: boundDiagnosticRecordFn(record),
				})),
		} satisfies ApplicationDiagnostics;
	},
);
