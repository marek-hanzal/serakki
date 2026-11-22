import { Effect } from "effect";
import { app, clipboard, ipcMain } from "electron";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";
import { ElectronMainRuntime } from "~electron/main/ElectronMainRuntime";
import type { TrustedRenderer } from "~electron/main/security/TrustedRenderer";

let registered = false;
const maxClipboardTextLength = 65_536;

/** Registers Studio's trusted-renderer clipboard text write. */
export const registerClipboardIpcFx = Effect.fn("registerClipboardIpcFx")(
	(trustedRenderer: TrustedRenderer) =>
		Effect.sync(() => {
			if (registered) throw new Error("Studio clipboard IPC is already registered.");
			registered = true;
			ipcMain.handle(SerakkiElectronApi.channels.clipboardWriteText, (event, candidate) =>
				ElectronMainRuntime.runPromise(
					trustedRenderer.assertTrustedIpcSenderFx(event).pipe(
						Effect.andThen(
							Effect.tryPromise({
								try: async () => {
									if (
										typeof candidate !== "string" ||
										candidate.length > maxClipboardTextLength
									) {
										throw new Error("Clipboard text is invalid or too large.");
									}
									await clipboard.writeText(candidate);
								},
								catch: (cause) => cause,
							}),
						),
					),
				),
			);
			app.once("will-quit", () => {
				ipcMain.removeHandler(SerakkiElectronApi.channels.clipboardWriteText);
				registered = false;
			});
		}),
);
