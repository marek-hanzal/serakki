import { Effect, Exit, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vitest";

import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { bootstrapWindowModeSyncFx } from "~/window-mode/fx/bootstrapWindowModeSyncFx";
import { createElectronNativeWindowModeFx } from "~/window-mode/fx/createElectronNativeWindowModeFx";
import { NativeWindowMode } from "~/window-mode/service/NativeWindowMode";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { WindowModeReadyAtom } from "~/window-mode/atom/WindowModeReadyAtom";

it("publishes native modes only while the bootstrap subscription Scope is alive", async () => {
	let listenerFn: ((mode: WindowModeSchema.Type) => void) | undefined;
	const unsubscribeFn = vi.fn(() => {
		listenerFn = undefined;
	});
	const getApiFn = () => ({
		writeModeFn: async () => undefined,
		onModeChangedFn: (candidateFn: (mode: WindowModeSchema.Type) => void) => {
			listenerFn = candidateFn;
			return unsubscribeFn;
		},
	});
	const nativeWindowMode = Effect.runSync(createElectronNativeWindowModeFx(getApiFn));
	const registry = AtomRegistry.make();
	const scope = Effect.runSync(Scope.make());
	try {
		await Effect.runPromise(
			bootstrapWindowModeSyncFx().pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
				Effect.provideService(NativeWindowMode, nativeWindowMode),
				Scope.provide(scope),
			),
		);
		listenerFn?.("fullscreen");
		expect(registry.get(WindowModeAtom)).toBe("fullscreen");
		expect(registry.get(WindowModeReadyAtom)).toBe(true);
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(unsubscribeFn).toHaveBeenCalledOnce();
		expect(listenerFn).toBeUndefined();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		registry.dispose();
	}
});
