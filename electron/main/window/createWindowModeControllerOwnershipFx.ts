import type { BrowserWindow } from "electron";
import { Effect } from "effect";
import type { WindowModeController } from "./createWindowModeControllerFx";

type WindowModeWindow = Pick<BrowserWindow, "once">;

export interface WindowModeControllerOwnership {
	readonly attachControllerFx: (
		window: WindowModeWindow,
		controller: WindowModeController,
	) => Effect.Effect<void, never, never>;
	readonly readControllerFx: (
		window: WindowModeWindow,
	) => Effect.Effect<WindowModeController, unknown, never>;
}

/** Creates the Electron-main owner for controllers attached to BrowserWindow instances. */
export const createWindowModeControllerOwnershipFx = Effect.fn(
	"createWindowModeControllerOwnershipFx",
)(() =>
	Effect.sync((): WindowModeControllerOwnership => {
		const controllersByWindow = new WeakMap<WindowModeWindow, WindowModeController>();
		return Object.freeze({
			attachControllerFx: (window: WindowModeWindow, controller: WindowModeController) =>
				Effect.sync(() => {
					controllersByWindow.set(window, controller);
					window.once("closed", () => controllersByWindow.delete(window));
				}),
			readControllerFx: (window: WindowModeWindow) =>
				Effect.try({
					try: () => {
						const controller = controllersByWindow.get(window);
						if (controller === undefined)
							throw new Error("The BrowserWindow has no window-mode controller.");
						return controller;
					},
					catch: (cause) => cause,
				}),
		});
	}),
);
