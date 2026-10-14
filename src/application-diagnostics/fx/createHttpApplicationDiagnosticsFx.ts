import { Effect } from "effect";
import { hc, parseResponse } from "hono/client";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { DiagnosticsApi } from "~/application-backend/http/DiagnosticsApi";
import type { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";

/** Disposable HTTP log writes cannot replace product failures; directory actions stay native. */
export const createHttpApplicationDiagnosticsFx = Effect.fn("createHttpApplicationDiagnosticsFx")(
	(connection: BackendConnection) => {
		const client = hc<typeof DiagnosticsApi>(connection.baseUrl, {
			fetch: connection.fetchFn,
		});
		let applicationWarned = false;
		let diagnosticWarned = false;
		const reportApplicationFailureFn = (cause: unknown) => {
			if (applicationWarned) return;
			applicationWarned = true;
			console.warn("Serakki application diagnostics are unavailable.", cause);
		};
		const reportDiagnosticFailureFn = (cause: unknown) => {
			if (diagnosticWarned) return;
			diagnosticWarned = true;
			console.warn("Serakki diagnostics are unavailable.", cause);
		};
		return Effect.succeed({
			writeApplicationLogFx: (record) =>
				Effect.sync(() => {
					void parseResponse(
						client.diagnostics.application.$post({
							json: record,
						}),
					).catch(reportApplicationFailureFn);
				}),
			writeDiagnosticRecordFx: (record) =>
				Effect.sync(() => {
					void parseResponse(
						client.diagnostics.record.$post({
							json: record,
						}),
					).catch(reportDiagnosticFailureFn);
				}),
		} satisfies ApplicationDiagnostics);
	},
);
