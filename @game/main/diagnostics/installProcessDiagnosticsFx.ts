import { app } from "electron";
import { Effect } from "effect";
import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import type { redactDiagnosticPathsFn } from "~/diagnostics/fn/redactDiagnosticPathsFn";
import type { ApplicationLogRecordSchema } from "~/diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticLog } from "~/diagnostics/service/DiagnosticLog";
import { ElectronMainRuntime } from "../ElectronMainRuntime";

export namespace installProcessDiagnosticsFx {
	export interface Props {
		readonly diagnostics: Pick<DiagnosticLog, "writeApplicationFx" | "closeFx">;
		readonly pathRoots: readonly redactDiagnosticPathsFn.Root[];
	}
}

/**
 * Records the main process start, a fatal main-process error and the stop, and closes the log on
 * will-quit. A failed log write only reaches the console, never the process.
 */
export const installProcessDiagnosticsFx = Effect.fn("installProcessDiagnosticsFx")(function* ({
	diagnostics,
	pathRoots,
}: installProcessDiagnosticsFx.Props) {
	const formatCauseTextFn = (cause: unknown) =>
		formatApplicationDiagnosticTextFn({
			value: cause,
			pathRoots,
		});
	const writeApplicationSafelyFx = (record: ApplicationLogRecordSchema.Type) =>
		diagnostics.writeApplicationFx(record).pipe(
			Effect.catch((cause) =>
				Effect.sync(() =>
					console.error(
						formatApplicationDiagnosticTextFn({
							value: cause,
							pathRoots,
						}),
					),
				),
			),
		);
	yield* diagnostics
		.writeApplicationFx({
			level: "info",
			message: "Application started",
			body: "Electron main entered the application lifecycle.",
		})
		.pipe(
			Effect.catch((cause) =>
				Effect.sync(() =>
					console.error(
						formatApplicationDiagnosticTextFn({
							value: cause,
							pathRoots,
						}),
					),
				),
			),
		);
	yield* Effect.sync(() => {
		const reportFatalProcessErrorFn = (
			error: Error,
			origin: NodeJS.UncaughtExceptionOrigin,
		) => {
			try {
				ElectronMainRuntime.runSync(
					diagnostics.writeApplicationFx({
						level: "fatal",
						message: "Main process crashed",
						body: formatApplicationDiagnosticTextFn({
							value: error,
							pathRoots,
							prefix: `Origin: ${origin}`,
						}),
					}),
				);
			} catch (cause) {
				console.error(
					"Serakki could not record the fatal main-process error.",
					formatApplicationDiagnosticTextFn({
						value: cause,
						pathRoots,
					}),
				);
			}
		};
		process.on("uncaughtExceptionMonitor", reportFatalProcessErrorFn);
		app.once("will-quit", () => {
			process.off("uncaughtExceptionMonitor", reportFatalProcessErrorFn);
			void ElectronMainRuntime.runPromise(
				diagnostics
					.writeApplicationFx({
						level: "info",
						message: "Application stopping",
						body: "Electron emitted will-quit.",
					})
					.pipe(Effect.andThen(diagnostics.closeFx)),
			).catch((cause) => {
				console.error(
					"Serakki diagnostic log could not be closed.",
					formatApplicationDiagnosticTextFn({
						value: cause,
						pathRoots,
					}),
				);
			});
		});
	});
	return {
		formatCauseTextFn,
		writeApplicationSafelyFx,
	};
});
