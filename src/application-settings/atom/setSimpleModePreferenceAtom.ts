import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { SimpleModePreferenceAtom } from "~/application-settings/atom/SimpleModePreferenceAtom";

/** Refresh only after the canonical preferences owner accepts the new default. */
export const setSimpleModePreferenceAtom = RendererCommandRuntime.fn((enabled: boolean) =>
	Effect.gen(function* () {
		yield* (yield* SimpleModePreferences).writeFx(enabled);
		yield* Atom.refresh(SimpleModePreferenceAtom);
	}).pipe(Effect.uninterruptible),
).pipe(Atom.setIdleTTL(0));
