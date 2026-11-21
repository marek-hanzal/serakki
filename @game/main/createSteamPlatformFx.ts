// long-file: 287 lines; one process-owned Steam SDK Scope: native load, App ID environment, init/shutdown, callback dispatch, identity, overlay and window attachment share the native handle, overlay state and open flag.
import { Effect, Exit, Scope } from "effect";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";
import type { BrowserWindow } from "electron";
import { PlatformOverlayError } from "~/platform-overlay/error/PlatformOverlayError";
import type { PlatformOverlay } from "~/platform-overlay/service/PlatformOverlay";
import { PlatformOverlaySchema } from "~/platform-overlay/schema/PlatformOverlaySchema";
import { loadSteamNativeFx } from "./loadSteamNativeFx";
import { attachSteamOverlaySurfaceFx } from "./attachSteamOverlaySurfaceFx";
import { PlatformIdentityError } from "~/platform-identity/error/PlatformIdentityError";
import { PlatformIdentitySchema } from "~/platform-identity/schema/PlatformIdentitySchema";
import type { PlatformIdentity } from "~/platform-identity/service/PlatformIdentity";

export namespace createSteamPlatformFx {
	export interface Output {
		readonly identity: PlatformIdentity;
		readonly overlay: PlatformOverlay;
		readonly attachWindowFx: (window: BrowserWindow) => Effect.Effect<void>;
	}
}

/**
 * One process-owned SDK Scope; neither renderer replacement nor game switching reinitializes it.
 * A later initialization follows its closure. The host supplies `SteamAppId` for the SDK
 * lifetime and restores it on closure (no `steam_appid.txt`; a contradictory inherited App ID is
 * rejected) and loads the exact redistributable path it was given. Callbacks use ManualDispatch
 * on one scoped fiber, return borrowed callbacks before entering JavaScript and stop before
 * `SteamAPI_Shutdown` and unload. Initialization failure never blocks Game.
 */
export const createSteamPlatformFx = Effect.fn("createSteamPlatformFx")(
	(props: { readonly appId: number; readonly libraryPath: string | undefined }) =>
		Effect.gen(function* () {
			const libraryPath = props.libraryPath;
			const scope = yield* Scope.fork(yield* Scope.Scope);
			return yield* Effect.gen(function* () {
				if (libraryPath === undefined)
					return yield* Effect.fail(
						new Error(
							"Steam integration is unsupported on this platform and architecture.",
						),
					);
				const native = yield* Effect.acquireRelease(
					loadSteamNativeFx(libraryPath),
					(value) => Effect.sync(() => value.closeFn()),
				);
				yield* Effect.acquireRelease(
					Effect.try(() => {
						const previous = process.env.SteamAppId;
						if (previous !== undefined && previous !== String(props.appId))
							throw new Error(
								"The Steam launch App ID does not match this application mode.",
							);
						process.env.SteamAppId = String(props.appId);
						return previous;
					}),
					(previous) =>
						Effect.sync(() => {
							if (previous === undefined) delete process.env.SteamAppId;
							else process.env.SteamAppId = previous;
						}),
				);
				yield* Effect.acquireRelease(
					Effect.try(() => native.initFn()),
					() => Effect.sync(() => native.shutdownFn()),
				);
				const overlayListeners = new Set<() => void>();
				const windows = new Set<BrowserWindow>();
				let overlayActive = false;
				let surfaceFailure: string | undefined;
				let open = true;
				let callbackFailure: PlatformIdentityError | undefined;
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => {
						open = false;
						overlayListeners.clear();
						windows.clear();
					}),
				);
				const readFx: PlatformIdentity["readFx"] = Effect.suspend(() => {
					if (callbackFailure !== undefined) return Effect.fail(callbackFailure);
					return Effect.try({
						try: () => {
							if (!open)
								return PlatformIdentitySchema.parse({
									type: "unavailable",
									provider: "steam",
									reason: "closed",
									message: "The Steam integration has stopped.",
								});
							const user = native.identityFn();
							if (user === undefined)
								return PlatformIdentitySchema.parse({
									type: "unavailable",
									provider: "steam",
									reason: "disconnected",
									message: "The Steam client is no longer running.",
								});
							return PlatformIdentitySchema.parse({
								type: "ready",
								provider: "steam",
								user: {
									id: String(user.id),
									name: user.name,
								},
							});
						},
						catch: (cause) =>
							new PlatformIdentityError({
								cause,
							}),
					});
				});
				const overlay: PlatformOverlay = {
					readFx: Effect.try({
						try: () => {
							if (!open)
								return PlatformOverlaySchema.parse({
									type: "unavailable",
									provider: "steam",
									message: "The Steam integration has stopped.",
								});
							if (callbackFailure !== undefined) throw callbackFailure;
							if (surfaceFailure !== undefined)
								return PlatformOverlaySchema.parse({
									type: "unavailable",
									provider: "steam",
									message: surfaceFailure,
								});
							if (!native.enabledFn())
								return PlatformOverlaySchema.parse({
									type: "unavailable", provider: "steam",
									message: "Steam overlay is not attached. Enable it in Steam and launch the game from Steam; startup may take a few seconds.",
								});
							return PlatformOverlaySchema.parse({
								type: "ready",
								provider: "steam",
							});
						},
						catch: (cause) =>
							new PlatformOverlayError({
								message: "Could not read Steam overlay availability.",
								cause,
							}),
					}),
					openFx: (destination) =>
						Effect.gen(function* () {
							const state = yield* overlay.readFx;
							if (state.type !== "ready")
								return yield* Effect.fail(
									new PlatformOverlayError({
										message:
											state.type === "unavailable"
												? state.message
												: "Steam overlay is unavailable.",
									}),
								);
							yield* Effect.try({
								try: () => native.activateFn(destination, props.appId),
								catch: (cause) =>
									new PlatformOverlayError({
										message: "Could not request the Steam overlay.",
										cause,
									}),
							});
						}),
				};
				yield* Effect.forkScoped(
					Effect.forever(
						Effect.sleep("100 millis").pipe(
							Effect.andThen(
								Effect.try(() => native.dispatchFn((active) => {
									if (active && !overlayActive)
										for (const listenerFn of overlayListeners) listenerFn();
									overlayActive = active;
								})),
							),
						),
					).pipe(
						Effect.catch((cause) =>
							Effect.sync(() => {
								callbackFailure = new PlatformIdentityError({
									cause,
								});
							}),
						),
					),
				);
				// Presentation has a different cadence from SDK dispatch; neither advances game time.
				if (process.platform === "win32")
					yield* Effect.forkScoped(
						Effect.forever(
							Effect.sleep("30 millis").pipe(
								Effect.andThen(
									Effect.try(() => {
										if (!native.presentFn()) return;
										for (const window of windows)
											if (!window.isDestroyed())
												window.webContents.invalidate();
									}),
								),
							),
						).pipe(
							Effect.catch((cause) =>
								Effect.sync(() => {
									surfaceFailure = `Steam overlay presentation failed: ${String(cause.cause)}`;
								}),
							),
						),
					);

				return {
					identity: {
						readFx,
					},
					overlay,
					attachWindowFx: (window) =>
						Effect.gen(function* () {
							const pauseFn = () => {
								if (!window.isDestroyed())
									window.webContents.send(
										SerakkiElectronApi.channels.systemPaused,
									);
							};
							windows.add(window);
							overlayListeners.add(pauseFn);
							const retireFn = () => {
								windows.delete(window);
								overlayListeners.delete(pauseFn);
							};
							window.once("closed", retireFn);
							yield* Effect.addFinalizer(() =>
								Effect.sync(() => {
									window.removeListener("closed", retireFn);
									retireFn();
								}),
							);
							if (overlayActive) pauseFn();
							if (process.platform === "darwin" && native.attachFn !== undefined)
								yield* attachSteamOverlaySurfaceFx(window, native.attachFn).pipe(
									Effect.catch((cause) =>
										Effect.sync(() => {
											surfaceFailure = cause.message;
										}),
									),
								);
						}).pipe(Scope.provide(scope)),
				} satisfies createSteamPlatformFx.Output;
			}).pipe(
				Scope.provide(scope),
				Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))),
				Effect.catch((cause) => {
					const message = String(cause.cause ?? cause.message);
					return Effect.succeed({
						identity: {
							readFx: Effect.succeed(
								PlatformIdentitySchema.parse({
									type: "unavailable",
									provider: "steam",
									reason:
										libraryPath === undefined
											? "unsupported"
											: "initialization",
									message,
								}),
							),
						},
						overlay: {
							readFx: Effect.succeed(
								PlatformOverlaySchema.parse({
									type: "unavailable",
									provider: "steam",
									message,
								}),
							),
							openFx: () =>
								Effect.fail(
									new PlatformOverlayError({
										message,
									}),
								),
						},
						attachWindowFx: () => Effect.void,
					} satisfies createSteamPlatformFx.Output);
				}),
			);
		}),
);
