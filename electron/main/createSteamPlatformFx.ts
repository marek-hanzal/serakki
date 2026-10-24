import { Effect, Exit, Scope } from "effect";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";
import type { BrowserWindow } from "electron";
import { match } from "ts-pattern";
import { PlatformOverlayError } from "~/platform-overlay/error/PlatformOverlayError";
import type { PlatformOverlay } from "~/platform-overlay/service/PlatformOverlay";
import { PlatformOverlaySchema } from "~/platform-overlay/schema/PlatformOverlaySchema";
import { attachSteamOverlaySurfaceFx } from "./attachSteamOverlaySurfaceFx";
import { z } from "zod";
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

/** One process-owned SDK Scope; neither renderer replacement nor game switching reinitializes it. */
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
				const { default: koffi } = yield* Effect.tryPromise(() => import("koffi"));
				const library = yield* Effect.acquireRelease(
					Effect.try(() => koffi.load(libraryPath)),
					(value) => Effect.sync(() => value.unload()),
				);
				// These signatures and interface versions are pinned to Valve SDK 1.65.
				const {
					initFn,
					shutdownFn,
					dispatchInitFn,
					pipeFn,
					frameFn,
					nextFn,
					freeFn,
					utilsFn,
					overlayEnabledFn,
					overlayPresentFn,
					overlayOpenFn,
					overlayStoreFn,
					overlayWebFn,
					runningFn,
					userFn,
					friendsFn,
					idFn,
					nameFn,
				} = yield* Effect.try(() => ({
					initFn: library.func("int SteamAPI_InitFlat(_Out_ uint8_t *error)"),
					shutdownFn: library.func("void SteamAPI_Shutdown()"),
					dispatchInitFn: library.func("void SteamAPI_ManualDispatch_Init()"),
					pipeFn: library.func("int SteamAPI_GetHSteamPipe()"),
					frameFn: library.func("void SteamAPI_ManualDispatch_RunFrame(int pipe)"),
					nextFn: library.func(
						"bool SteamAPI_ManualDispatch_GetNextCallback(int pipe, _Out_ uint8_t *message)",
					),
					freeFn: library.func("void SteamAPI_ManualDispatch_FreeLastCallback(int pipe)"),
					utilsFn: library.func("void *SteamAPI_SteamUtils_v011()"),
					overlayEnabledFn: library.func(
						"bool SteamAPI_ISteamUtils_IsOverlayEnabled(void *utils)",
					),
					overlayPresentFn: library.func(
						"bool SteamAPI_ISteamUtils_BOverlayNeedsPresent(void *utils)",
					),
					overlayOpenFn: library.func(
						"void SteamAPI_ISteamFriends_ActivateGameOverlay(void *friends, const char *dialog)",
					),
					overlayStoreFn: library.func(
						"void SteamAPI_ISteamFriends_ActivateGameOverlayToStore(void *friends, uint32_t appId, int flag)",
					),
					overlayWebFn: library.func(
						"void SteamAPI_ISteamFriends_ActivateGameOverlayToWebPage(void *friends, const char *url, int mode)",
					),
					runningFn: library.func("bool SteamAPI_IsSteamRunning()"),
					userFn: library.func("void *SteamAPI_SteamUser_v023()"),
					friendsFn: library.func("void *SteamAPI_SteamFriends_v018()"),
					idFn: library.func("uint64_t SteamAPI_ISteamUser_GetSteamID(void *user)"),
					nameFn: library.func(
						"const char *SteamAPI_ISteamFriends_GetPersonaName(void *friends)",
					),
				}));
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
					Effect.try(() => {
						const error = Buffer.alloc(1024);
						if (initFn(error) !== 0)
							throw new Error(
								error.toString("utf8").split("\0")[0] ||
									"Steam initialization failed.",
							);
					}),
					() => Effect.sync(shutdownFn),
				);
				yield* Effect.try(dispatchInitFn);
				const pipe = yield* Effect.try(() => z.number().int().positive().parse(pipeFn()));
				// SDK 1.65 CallbackMsg_t uses pack(4) on POSIX and pack(8) on Windows.
				const callbackType = yield* Effect.try(() =>
					koffi.struct({
						user: "int32_t",
						id: "int32_t",
						payload: [
							process.platform === "win32" ? 8 : 4,
							"void *",
						],
						size: "int32_t",
					}),
				);
				const callbackMessage = Buffer.alloc(koffi.sizeof(callbackType));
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
							if (!runningFn())
								return PlatformIdentitySchema.parse({
									type: "unavailable",
									provider: "steam",
									reason: "disconnected",
									message: "The Steam client is no longer running.",
								});
							const user: unknown = userFn();
							const friends: unknown = friendsFn();
							if (user === null || friends === null)
								throw new Error("Steam identity interfaces are unavailable.");
							const id: unknown = idFn(user);
							if (typeof id !== "bigint" || id <= 0n)
								throw new Error("Steam returned an invalid user ID.");
							return PlatformIdentitySchema.parse({
								type: "ready",
								provider: "steam",
								user: {
									id: String(id),
									name: z.string().parse(nameFn(friends)),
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
							if (!runningFn())
								return PlatformOverlaySchema.parse({
									type: "unavailable",
									provider: "steam",
									message: "The Steam client is no longer running.",
								});
							const utils: unknown = utilsFn();
							if (utils === null || !overlayEnabledFn(utils))
								return PlatformOverlaySchema.parse({
									type: "unavailable",
									provider: "steam",
									message:
										"Steam overlay is not attached. Enable it in Steam and launch the game from Steam; startup may take a few seconds.",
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
								try: () => {
									const friends: unknown = friendsFn();
									if (friends === null)
										throw new Error("Steam friends interface is unavailable.");
									match(destination)
										.with("friends", () => overlayOpenFn(friends, "Friends"))
										.with("store", () =>
											overlayStoreFn(friends, props.appId, 0),
										)
										.with("community", () =>
											overlayWebFn(
												friends,
												`https://steamcommunity.com/app/${props.appId}`,
												0,
											),
										)
										.exhaustive();
								},
								catch: (cause) =>
									new PlatformOverlayError({
										message: "Could not request the Steam overlay.",
										cause,
									}),
							});
						}),
				};
				// Manual dispatch replaces RunCallbacks entirely. Every borrowed message is freed,
				// including irrelevant callbacks and failures in payload admission/listener delivery.
				yield* Effect.forkScoped(
					Effect.forever(
						Effect.sleep("100 millis").pipe(
							Effect.andThen(
								Effect.try(() => {
									frameFn(pipe);
									while (nextFn(pipe, callbackMessage)) {
										try {
											const message = z
												.object({
													id: z.number(),
													payload: z.unknown(),
													size: z.number(),
												})
												.parse(koffi.decode(callbackMessage, callbackType));
											if (message.id !== 331) continue;
											if (
												message.size < 12 ||
												message.payload === null ||
												message.payload === undefined
											)
												throw new Error("Invalid Steam overlay callback.");
											const active =
												z
													.number()
													.int()
													.min(0)
													.max(1)
													.parse(
														koffi.decode(message.payload, "uint8_t"),
													) === 1;
											if (active && !overlayActive)
												for (const listenerFn of overlayListeners)
													listenerFn();
											overlayActive = active;
										} finally {
											freeFn(pipe);
										}
									}
								}),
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
				if (process.platform !== "darwin")
					yield* Effect.forkScoped(
						Effect.forever(
							Effect.sleep("30 millis").pipe(
								Effect.andThen(
									Effect.try(() => {
										if (!overlayPresentFn(utilsFn())) return;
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
							if (process.platform === "darwin")
								yield* attachSteamOverlaySurfaceFx(window).pipe(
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
