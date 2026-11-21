import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { SimpleModePreferenceAtom } from "~/settings/atom/SimpleModePreferenceAtom";

/** Refresh only after the canonical preferences owner accepts the global choice. */
export const setSimpleModePreferenceAtom = RendererCommandRuntime.fn((enabled: boolean) =>
	Effect.gen(function* () {
		yield* (yield* PlayerPreferences).updateFx({
			simpleMode: enabled,
		});
		yield* Atom.set(SimpleModePreferenceAtom, enabled);
	}).pipe(Effect.uninterruptible),
).pipe(Atom.setIdleTTL(0));
