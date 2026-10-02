import { app, BrowserWindow, ipcMain, Menu, screen } from "electron";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect, Exit } from "effect";
import { SerakkiWindowTitle } from "~/application-build/constant/SerakkiWindowTitle";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";
import { ElectronMainError } from "./ElectronMainError";
import { registerControlledWindowCloseFx } from "./registerControlledWindowCloseFx";
import type { TrustedRenderer } from "./security/TrustedRenderer";
import { createWindowModeControllerFx } from "./window/createWindowModeControllerFx";
import { calculateInitialWindowBoundsFn } from "./window/fn/calculateInitialWindowBoundsFn";
import type { WindowModeControllerOwnership } from "./window/createWindowModeControllerOwnershipFx";
import type { WindowPreferences } from "./window/createFilesystemWindowPreferencesFx";
import type { WindowModeSchema } from "../contract/window/WindowModeSchema";

export namespace createMainWindowFx {
	export interface Props {
		readonly trustedRenderer: Pick<
			TrustedRenderer,
			| "registerWindowFx"
			| "isTrustedIpcSenderFn"
			| "packagedRendererUrl"
			| "developmentRendererUrl"
		>;
		readonly windowMode: WindowModeSchema.Type;
		readonly windowModeControllerOwnership: WindowModeControllerOwnership;
		readonly windowPreferences: WindowPreferences;
	}
}

export const createMainWindowFx = Effect.fn("createMainWindowFx")(
	({
		trustedRenderer,
		windowMode,
		windowModeControllerOwnership,
		windowPreferences,
	}: createMainWindowFx.Props) =>
		Effect.gen(function* () {
			const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
			const bounds = calculateInitialWindowBoundsFn(display.workArea);
			Menu.setApplicationMenu(null);
			const window = new BrowserWindow({
				...bounds,
				show: false,
				title: SerakkiWindowTitle,
				icon: app.isPackaged
					? fileURLToPath(new URL("../renderer/icon-512.png", import.meta.url))
					: resolve("public/icon-512.png"),
				backgroundColor: "#000000",
				fullscreen: windowMode === "fullscreen",
				fullscreenable: true,
				resizable: true,
				webPreferences: {
					preload: fileURLToPath(new URL("../preload/index.cjs", import.meta.url)),
					contextIsolation: true,
					nodeIntegration: false,
					sandbox: true,
					navigateOnDragDrop: false,
				},
			});
			// Keep native zoom/fullscreen available while rejecting manual edge and corner dragging.
			window.on("will-resize", (event) => event.preventDefault());

			const onReadyToShowFn = () => {
				window.show();
				window.webContents.send(SerakkiElectronApi.channels.windowVisible);
			};

			return yield* Effect.gen(function* () {
				yield* trustedRenderer.registerWindowFx(window);
				if (windowMode === "bordered") {
					yield* Effect.sync(() => window.maximize());
				}
				const windowModeController = yield* createWindowModeControllerFx({
					initialMode: windowMode,
					window,
					windowPreferences,
				});
				yield* windowModeControllerOwnership.attachControllerFx(
					window,
					windowModeController,
				);
				yield* registerControlledWindowCloseFx({
					window,
					ipc: ipcMain,
					trustedRenderer,
				});
				window.once("ready-to-show", onReadyToShowFn);

				yield* Effect.tryPromise({
					try: async () => {
						if (trustedRenderer.packagedRendererUrl !== undefined) {
							await window.loadURL(trustedRenderer.packagedRendererUrl);
						} else if (trustedRenderer.developmentRendererUrl !== undefined) {
							await window.loadURL(
								new URL(
									"electron-renderer.html",
									trustedRenderer.developmentRendererUrl,
								).href,
							);
							window.webContents.openDevTools({
								mode: "detach",
							});
						} else {
							await window.loadURL("serakki://app/");
						}
					},
					catch: (cause) =>
						new ElectronMainError({
							operation: "load the Serakki renderer",
							cause,
						}),
				});
				return window;
			}).pipe(
				Effect.onExit((exit) =>
					Exit.isSuccess(exit)
						? Effect.void
						: Effect.sync(() => {
								window.removeListener("ready-to-show", onReadyToShowFn);
								if (!window.isDestroyed()) window.destroy();
							}),
				),
			);
		}),
);
