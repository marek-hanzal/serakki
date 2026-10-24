import type { BrowserWindow } from "electron";
import { app } from "electron";
import { join, resolve } from "node:path";
import { Effect } from "effect";
import { PlatformOverlayError } from "~/platform-overlay/error/PlatformOverlayError";

/** Owns one opaque Cocoa child view, never a second window or a copy of game pixels. */
export const attachSteamOverlaySurfaceFx = Effect.fn("attachSteamOverlaySurfaceFx")(
	(window: BrowserWindow) =>
		Effect.gen(function* () {
			const { default: koffi } = yield* Effect.tryPromise({
				try: () => import("koffi"),
				catch: (cause) =>
					new PlatformOverlayError({
						message: "Could not load the native Steam overlay surface.",
						cause,
					}),
			});
			const library = yield* Effect.acquireRelease(
				Effect.try({
					try: () =>
						koffi.load(
							join(
								app.isPackaged
									? join(process.resourcesPath, "steam")
									: resolve(".out/desktop/steam"),
								"osx/libserakki_overlay.dylib",
							),
						),
					catch: (cause) =>
						new PlatformOverlayError({
							message: "The native Steam overlay surface is missing or unavailable.",
							cause,
						}),
				}),
				// Cocoa's class/image may remain loaded until process exit. View retirement is explicit.
				(library) => Effect.sync(() => library.unload()),
			);
			yield* Effect.acquireRelease(
				Effect.try({
					try: () => {
						const attachFn = library.func("void *serakki_overlay_attach(void *parent)");
						const detachFn = library.func("void serakki_overlay_detach(void *view)");
						const handle: unknown = attachFn(
							koffi.decode(window.getNativeWindowHandle(), "void *"),
						);
						if (handle === null)
							throw new Error("Metal overlay surface initialization failed.");
						let attached = true;
						const detachOnceFn = () => {
							if (!attached) return;
							attached = false;
							detachFn(handle);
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
