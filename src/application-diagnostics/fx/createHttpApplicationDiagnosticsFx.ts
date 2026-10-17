import { diagnosticsBatchFn } from "~/application-backend/serverfn/DiagnosticsServerFns";
import { Effect, Semaphore } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { createRemoteDiagnosticLogFx } from "~/application-diagnostics/fx/createRemoteDiagnosticLogFx";
import type { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import {
	type DiagnosticBatchSchema,
	diagnosticBatchByteLimit,
	diagnosticBatchRecordLimit,
} from "~/application-diagnostics/schema/DiagnosticBatchSchema";
interface PendingRecord {
	readonly value: DiagnosticBatchSchema.Type["records"][number];
	readonly bytes: number;
}
/** One scoped sender batches a bounded diagnostic tail; lifecycle and fatal flushes share its write lock. */
export const createHttpApplicationDiagnosticsFx = Effect.fn("createHttpApplicationDiagnosticsFx")(
	function* (connection: BackendConnection, fileSystem?: RemoteFileSystem) {
		const scope = yield* Effect.scope;
		const remote =
			fileSystem === undefined ? undefined : yield* createRemoteDiagnosticLogFx(fileSystem);
		const writes = yield* Semaphore.make(1);
		const encoder = new TextEncoder();
		const emptyBytes = encoder.encode(
			JSON.stringify({
				records: [],
			}),
		).byteLength;
		let pending: PendingRecord[] = [];
		let pendingBytes = emptyBytes;
		let warned = false;
		const reportFailureFx = (cause: unknown) =>
			Effect.sync(() => {
				if (warned) return;
				warned = true;
				console.warn("Serakki diagnostic batches are unavailable.", cause);
			});
		const appendFx = (value: PendingRecord["value"]) =>
			Effect.try({
				try: () => {
					const snapshot = structuredClone(value);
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
				if (remote !== undefined)
					return remote
						.writeBatchFx({
							records,
						})
						.pipe(Effect.catch(reportFailureFx));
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
		const flushInScopeFx = flushFx.pipe(
			Effect.forkIn(scope, {
				startImmediately: true,
			}),
			Effect.asVoid,
		);
		yield* Effect.sleep("5 minutes").pipe(
			Effect.andThen(flushFx),
			Effect.forever,
			Effect.forkScoped,
		);
		return {
			writeApplicationLogFx: (record) =>
				appendFx({
					type: "application",
					record,
				}).pipe(Effect.andThen(record.level === "fatal" ? flushInScopeFx : Effect.void)),
			writeDiagnosticRecordFx: (
				record,
				delivery?: {
					readonly flush: true;
				},
			) =>
				appendFx({
					type: "diagnostic",
					record,
				}).pipe(Effect.andThen(delivery?.flush === true ? flushInScopeFx : Effect.void)),
		} satisfies ApplicationDiagnostics;
	},
);
