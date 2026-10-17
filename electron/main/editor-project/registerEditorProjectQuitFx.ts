import { app } from "electron";
import { Effect } from "effect";
import { ElectronMainRuntime } from "../ElectronMainRuntime";

/** Keeps Electron alive until the process-owned Editor target has drained once. */
export const registerEditorProjectQuitFx = (closeFx: Effect.Effect<void>) =>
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
						"Serakki could not settle Editor persistence before quitting.",
						cause,
					);
				})
				.finally(() => {
					phase = "closed";
					app.quit();
				});
		});
	});
