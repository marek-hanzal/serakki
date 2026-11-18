import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { WindowModeReadyAtom } from "~/window-mode/atom/WindowModeReadyAtom";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";

/** The renderer bootstrap Scope owns saved-mode observation and its native cleanup. */
export const bootstrapWindowModeSyncFx = Effect.fn("bootstrapWindowModeSyncFx")(function* () {
	const registry = yield* AtomRegistry.AtomRegistry;
	const preferences = yield* WindowModePreferences;
	yield* preferences.subscribeFx((mode) => {
		registry.set(WindowModeAtom, mode);
		registry.set(WindowModeReadyAtom, true);
	});
});
