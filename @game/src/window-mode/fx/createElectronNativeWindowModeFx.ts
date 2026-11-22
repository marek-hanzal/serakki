import { Effect, Semaphore } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { NativeWindowMode } from "~/window-mode/service/NativeWindowMode";
import { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";

/** Captures one host's mode-request admission and scopes native mode-change subscriptions. */
export const createElectronNativeWindowModeFx = Effect.fn("createElectronNativeWindowModeFx")(
	(getApiFn: () => SerakkiElectronApi.Api["window"]) =>
		Effect.gen(function* () {
			const writes = yield* Semaphore.make(1);
			return {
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
			} satisfies NativeWindowMode;
		}),
);
