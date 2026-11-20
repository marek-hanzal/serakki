import type { BrowserWindow } from "electron";
import { Effect } from "effect";
import { PlatformOverlayError } from "~/platform-overlay/error/PlatformOverlayError";

/**
 * Owns one opaque Cocoa child view, never a second window or a copy of game pixels. The transparent
 * MTKView presents at 33 Hz while Chromium keeps rendering the game; it retires once on window
 * closure and joins the latest Metal submission before SDK shutdown.
 */
export const attachSteamOverlaySurfaceFx = Effect.fn("attachSteamOverlaySurfaceFx")(
	(window: BrowserWindow, attachFn: (handle: Buffer) => () => void) =>
		Effect.gen(function* () {
			yield* Effect.acquireRelease(
				Effect.try({
					try: () => {
						const detachFn = attachFn(window.getNativeWindowHandle());
						let attached = true;
						const detachOnceFn = () => {
							if (!attached) return;
							attached = false;
							detachFn();
						};
						window.once("closed", detachOnceFn);
						return () => {
							window.removeListener("closed", detachOnceFn);
							detachOnceFn();
						};
					},
					catch: (cause) =>
						new PlatformOverlayError({
							message: "Could not attach the native Steam overlay surface.",
							cause,
						}),
				}),
				(detachFn) => Effect.sync(detachFn),
			);
		}),
);
