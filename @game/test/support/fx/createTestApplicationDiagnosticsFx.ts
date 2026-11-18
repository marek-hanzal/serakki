import { Effect } from "effect";
import type { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import type { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";

/** Provides callback diagnostics to higher-level ownership scenarios. */
export const createTestApplicationDiagnosticsFx = Effect.fn("createTestApplicationDiagnosticsFx")(
	(
		readApiFn: () =>
			| {
					writeFn: (
						record: import("~/application-diagnostics/schema/DiagnosticRecordSchema").DiagnosticRecordSchema.Type,
					) => Promise<void>;
					writeApplicationFn: (
						record: import("~/application-diagnostics/schema/ApplicationLogRecordSchema").ApplicationLogRecordSchema.Type,
					) => Promise<void>;
					openDirectoryFn: () => Promise<void>;
					exportFn: () => Promise<boolean>;
			  }
			| undefined,
	) => {
		let warnedAboutApplicationLogFailure = false;
		let warnedAboutDiagnosticFailure = false;
		const reportApplicationLogFailureFn = (cause: unknown) => {
			if (warnedAboutApplicationLogFailure) return;
			warnedAboutApplicationLogFailure = true;
			console.warn("Serakki application diagnostics are unavailable.", cause);
		};
		const reportDiagnosticFailureFn = (cause: unknown) => {
			if (warnedAboutDiagnosticFailure) return;
			warnedAboutDiagnosticFailure = true;
			console.warn("Serakki diagnostics are unavailable.", cause);
		};
		return Effect.succeed({
			writeApplicationLogFx: (record) =>
				Effect.sync(() => {
					try {
						const api = readApiFn();
						if (api === undefined) return;
						void api.writeApplicationFn(record).catch(reportApplicationLogFailureFn);
					} catch (cause) {
						reportApplicationLogFailureFn(cause);
					}
				}),
			writeDiagnosticRecordFx: (record) =>
				Effect.sync(() => {
					try {
						const api = readApiFn();
						if (api === undefined) return;
						void api.writeFn(record).catch(reportDiagnosticFailureFn);
					} catch (cause) {
						reportDiagnosticFailureFn(cause);
					}
				}),
			openDirectoryFx: Effect.tryPromise({
				try: () => {
					const api = readApiFn();
					if (api === undefined) throw new Error("Serakki diagnostics are unavailable.");
					return api.openDirectoryFn();
				},
				catch: (cause) => cause,
			}),
			exportFx: Effect.tryPromise({
				try: () => {
					const api = readApiFn();
					if (api === undefined) throw new Error("Serakki diagnostics are unavailable.");
					return api.exportFn();
				},
				catch: (cause) => cause,
			}),
		} satisfies ApplicationDiagnostics & DiagnosticsFiles);
	},
);
