import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";

/** Read accepted preference memory per Settings visit; Game bootstrap reads its service directly. */
export const SimpleModePreferenceAtom = RendererCommandRuntime.atom(
	SimpleModePreferences.pipe(Effect.flatMap((preferences) => preferences.readFx)),
).pipe(Atom.setIdleTTL(0));
