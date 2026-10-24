import { Effect, Exit, Scope } from "effect";
import { z } from "zod";
import { PlatformIdentityError } from "~/platform-identity/error/PlatformIdentityError";
import { PlatformIdentitySchema } from "~/platform-identity/schema/PlatformIdentitySchema";
import type { PlatformIdentity } from "~/platform-identity/service/PlatformIdentity";

/** One process-owned SDK Scope; neither renderer replacement nor game switching reinitializes it. */
export const createSteamPlatformIdentityFx = Effect.fn("createSteamPlatformIdentityFx")(
	(props: { readonly appId: number; readonly libraryPath: string | undefined }) =>
		Effect.gen(function* () {
			const libraryPath = props.libraryPath;
			if (libraryPath === undefined)
				return {
					readFx: Effect.succeed(
						PlatformIdentitySchema.parse({
							type: "unavailable",
							provider: "steam",
							reason: "unsupported",
							message:
								"Steam integration is unsupported on this platform and architecture.",
						}),
					),
				} satisfies PlatformIdentity;
			const scope = yield* Scope.fork(yield* Scope.Scope);
			return yield* Effect.gen(function* () {
				const { default: koffi } = yield* Effect.tryPromise(() => import("koffi"));
				const library = yield* Effect.acquireRelease(
					Effect.try(() => koffi.load(libraryPath)),
					(value) => Effect.sync(() => value.unload()),
				);
				// These signatures and interface versions are pinned to Valve SDK 1.65.
				const {
					initFn,
					shutdownFn,
					callbacksFn,
					runningFn,
					userFn,
					friendsFn,
					idFn,
					nameFn,
				} = yield* Effect.try(() => ({
					initFn: library.func("int SteamAPI_InitFlat(_Out_ uint8_t *error)"),
					shutdownFn: library.func("void SteamAPI_Shutdown()"),
					callbacksFn: library.func("void SteamAPI_RunCallbacks()"),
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
				let open = true;
				let callbackFailure: PlatformIdentityError | undefined;
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => {
						open = false;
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
				// Stop this child fiber before invalidating identity, shutting down SDK and unloading its library.
				yield* Effect.forkScoped(
					Effect.forever(
						Effect.sleep("100 millis").pipe(
							Effect.andThen(Effect.try(() => callbacksFn())),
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
				return {
					readFx,
				} satisfies PlatformIdentity;
			}).pipe(
				Scope.provide(scope),
				Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))),
				Effect.catch((cause) =>
					Effect.succeed({
						readFx: Effect.succeed(
							PlatformIdentitySchema.parse({
								type: "unavailable",
								provider: "steam",
								reason: "initialization",
								message: String(cause.cause),
							}),
						),
					} satisfies PlatformIdentity),
				),
			);
		}),
);
