import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { SimpleModePreferenceAtom } from "~/application-settings/atom/SimpleModePreferenceAtom";

/** Admit the global assistance preference before Settings or installed Games mount. */
export const bootstrapSimpleModeFx = Effect.fn("bootstrapSimpleModeFx")(function* () {
	yield* Atom.set(SimpleModePreferenceAtom, yield* (yield* SimpleModePreferences).readFx);
});
