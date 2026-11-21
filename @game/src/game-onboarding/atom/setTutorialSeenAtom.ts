import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Preferences } from "~/application-settings/service/Preferences";
import { TutorialSeenAtom } from "~/game-onboarding/atom/TutorialSeenAtom";

/** An accepted Settings change settles in preference memory before refreshing its read. */
export const setTutorialSeenAtom = RendererCommandRuntime.fn((seen: boolean) =>
	Effect.gen(function* () {
		yield* (yield* Preferences).updateFx({
			tutorialSeen: seen,
		});
		yield* Atom.refresh(TutorialSeenAtom);
	}).pipe(Effect.uninterruptible),
).pipe(Atom.setIdleTTL(0));
