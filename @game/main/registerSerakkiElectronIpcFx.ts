import type { PlatformOverlay } from "~/platform-overlay/service/PlatformOverlay";
import { PlatformOverlayDestinationSchema } from "~/platform-overlay/schema/PlatformOverlayDestinationSchema";
import {
	app,
	BrowserWindow,
	dialog,
	ipcMain,
	type IpcMainInvokeEvent,
	type WebContents,
} from "electron";
import { Effect } from "effect";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";
import { ElectronMainRuntime } from "./ElectronMainRuntime";
import type { SerakkiUserDataPaths } from "~/data/type/SerakkiUserDataPaths";
import type { TrustedRenderer } from "./security/TrustedRenderer";
import type { NativeClientAdmission } from "./security/NativeClientAdmission";
import { requestApplicationHardResetFx } from "./requestApplicationHardResetFx";

let registered = false;

export namespace registerSerakkiElectronIpcFx {
	export interface Props {
		readonly platformOverlay: PlatformOverlay;
		readonly captureClientFn: (sender: WebContents) => NativeClientAdmission;
		readonly trustedRenderer: TrustedRenderer;
		readonly userDataPaths: SerakkiUserDataPaths;
	}
}

/** Registers the Game-only Electron capabilities exposed through preload: platform overlay, game directory picker and hard reset. */
export const registerSerakkiElectronIpcFx = Effect.fn("registerSerakkiElectronIpcFx")(
	({
		platformOverlay,
		captureClientFn,
		trustedRenderer,
		userDataPaths,
	}: registerSerakkiElectronIpcFx.Props) =>
		Effect.sync(() => {
			if (registered) throw new Error("Serakki IPC is already registered.");
			registered = true;
			const runAuthorizedFn = <Value, Error>(
				event: IpcMainInvokeEvent,
				operation: Effect.Effect<Value, Error, never>,
			) =>
				ElectronMainRuntime.runPromise(
					trustedRenderer.assertTrustedIpcSenderFx(event).pipe(Effect.andThen(operation)),
				);

			ipcMain.handle(SerakkiElectronApi.channels.overlayRead, (event) =>
				runAuthorizedFn(event, platformOverlay.readFx),
			);
			ipcMain.handle(SerakkiElectronApi.channels.overlayOpen, (event, candidate) =>
				runAuthorizedFn(
					event,
					captureClientFn(event.sender).withActiveFx(
						Effect.try(() => PlatformOverlayDestinationSchema.parse(candidate)).pipe(
							Effect.flatMap((destination) => platformOverlay.openFx(destination)),
						),
					),
				),
			);
			ipcMain.handle(SerakkiElectronApi.channels.userDataHardReset, (event) =>
				runAuthorizedFn(
					event,
					captureClientFn(event.sender).withActiveFx(
						requestApplicationHardResetFx(userDataPaths.root),
					),
				),
			);
			ipcMain.handle(SerakkiElectronApi.channels.directorySelectImportFile, (event) =>
				runAuthorizedFn(
					event,
					Effect.gen(function* () {
						const window = BrowserWindow.fromWebContents(event.sender);
						if (window === null)
							return yield* Effect.fail(
								new Error("The game directory picker window is unavailable."),
							);
						const selection = yield* Effect.promise(() =>
							dialog.showOpenDialog(window, {
								properties: [
									"openDirectory",
								],
							}),
						);
						const sourcePath = selection.filePaths[0];
						return selection.canceled || sourcePath === undefined ? null : sourcePath;
					}),
				),
			);

			app.once("will-quit", () => {
				for (const channel of [
					SerakkiElectronApi.channels.overlayRead,
					SerakkiElectronApi.channels.overlayOpen,
					SerakkiElectronApi.channels.directorySelectImportFile,
					SerakkiElectronApi.channels.userDataHardReset,
				]) {
					ipcMain.removeHandler(channel);
				}
				registered = false;
			});
		}),
);
