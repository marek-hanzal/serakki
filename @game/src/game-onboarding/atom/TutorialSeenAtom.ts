import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";

/** Settings reads fresh preference memory each time it mounts, including after world entry. */
export const TutorialSeenAtom = RendererCommandRuntime.atom(
	PlayerPreferences.pipe(
		Effect.flatMap((preferences) => preferences.readFx),
		Effect.map((preferences) => preferences.tutorialSeen),
	),
).pipe(Atom.setIdleTTL(0));
