import { Effect, Semaphore } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";

/** Captures one host's write admission and scopes native mode-change subscriptions. */
export const createElectronWindowModePreferencesFx = Effect.fn(
	"createElectronWindowModePreferencesFx",
)((getApiFn: () => SerakkiElectronApi.Api["window"]) =>
	Effect.gen(function* () {
		const writes = yield* Semaphore.make(1);
		return {
			readFx: Effect.tryPromise({
				try: async () => WindowModeSchema.parse(await getApiFn().readModeFn()),
				catch: (cause) => cause,
			}),
			// Native application may outlive its UI caller; settlement still owns the permit.
			writeFx: (mode) =>
				writes.withPermits(1)(
					Effect.uninterruptible(
						Effect.tryPromise({
							try: () => getApiFn().writeModeFn(mode),
							catch: (cause) => cause,
						}),
					),
				),
			subscribeFx: (listenerFn) =>
				Effect.acquireRelease(
					Effect.try({
						try: () =>
							getApiFn().onModeChangedFn((candidate) =>
								listenerFn(WindowModeSchema.parse(candidate)),
							),
						catch: (cause) => cause,
					}),
					(unsubscribeFn) => Effect.sync(unsubscribeFn),
				).pipe(Effect.asVoid),
		} satisfies WindowModePreferences;
	}),
);
