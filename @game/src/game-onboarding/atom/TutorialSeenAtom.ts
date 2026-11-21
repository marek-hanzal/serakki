import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Preferences } from "~/application-settings/service/Preferences";

/** Settings reads fresh preference memory each time it mounts, including after world entry. */
export const TutorialSeenAtom = RendererCommandRuntime.atom(
	Preferences.pipe(
		Effect.flatMap((preferences) => preferences.readFx),
		Effect.map((preferences) => preferences.tutorialSeen),
	),
).pipe(Atom.setIdleTTL(0));
