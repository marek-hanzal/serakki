import { app, BrowserWindow } from "electron";
import { Effect } from "effect";
import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import type { redactDiagnosticPathsFn } from "~/diagnostics/fn/redactDiagnosticPathsFn";
import type { ApplicationLogRecordSchema } from "~/diagnostics/schema/ApplicationLogRecordSchema";
import { ElectronMainRuntime } from "../ElectronMainRuntime";

export namespace registerWindowReplacementFx {
	export interface Props {
		readonly createWindowFx: Effect.Effect<unknown, unknown, never>;
		readonly pathRoots: readonly redactDiagnosticPathsFn.Root[];
		readonly formatCauseTextFn: (cause: unknown) => string;
		readonly writeApplicationSafelyFx: (
			record: ApplicationLogRecordSchema.Type,
		) => Effect.Effect<void, never, never>;
	}
}

/** Recreates the main window when the activated application has none left. */
export const registerWindowReplacementFx = ({
	createWindowFx,
	pathRoots,
	formatCauseTextFn,
	writeApplicationSafelyFx,
}: registerWindowReplacementFx.Props) =>
	Effect.sync(() => {
		app.on("activate", () => {
			if (BrowserWindow.getAllWindows().length === 0) {
				void ElectronMainRuntime.runPromise(createWindowFx).catch((error) => {
					console.error(
						"Serakki could not create a replacement window.",
						formatApplicationDiagnosticTextFn({
							value: error,
							pathRoots,
						}),
					);
					void ElectronMainRuntime.runPromise(
						writeApplicationSafelyFx({
							level: "error",
							message: "Replacement window creation failed",
							body: formatCauseTextFn(error),
						}),
					);
				});
			}
		});
	});
