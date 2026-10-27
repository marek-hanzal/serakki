import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";

/** Settings reads fresh preference memory each time it mounts, including after world entry. */
export const TutorialSeenAtom = RendererCommandRuntime.atom(
	GameOnboardingPreferences.pipe(Effect.flatMap((preferences) => preferences.readFx)),
).pipe(Atom.setIdleTTL(0));
