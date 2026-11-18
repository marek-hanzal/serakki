import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import type { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";
import { app } from "electron";
import { Effect } from "effect";
import { ElectronMainRuntime } from "./ElectronMainRuntime";

/** Keeps Electron alive until its process-owned persistence targets have drained once. */
export const registerPersistenceQuitFx = (
	closeFx: Effect.Effect<void>,
	pathRoots: readonly redactDiagnosticPathsFn.Root[] = [],
) =>
	Effect.sync(() => {
		let phase: "idle" | "closing" | "closed" = "idle";
		app.on("will-quit", (event) => {
			if (phase === "closed") return;
			event.preventDefault();
			if (phase === "closing") return;
			phase = "closing";
			void ElectronMainRuntime.runPromise(closeFx)
				.catch((cause) => {
					console.error(
						"Serakki could not settle persistence before quitting.",
						formatApplicationDiagnosticTextFn({
							value: cause,
							pathRoots,
						}),
					);
				})
				.finally(() => {
					phase = "closed";
					app.quit();
				});
		});
	});
