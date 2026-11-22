import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { WindowModeReadyAtom } from "~/window-mode/atom/WindowModeReadyAtom";
import { NativeWindowMode } from "~/window-mode/service/NativeWindowMode";

/** The renderer bootstrap Scope owns published-mode observation and its native cleanup. */
export const bootstrapWindowModeSyncFx = Effect.fn("bootstrapWindowModeSyncFx")(function* () {
	const registry = yield* AtomRegistry.AtomRegistry;
	const nativeWindowMode = yield* NativeWindowMode;
	yield* nativeWindowMode.subscribeFx((mode) => {
		registry.set(WindowModeAtom, mode);
		registry.set(WindowModeReadyAtom, true);
	});
});
