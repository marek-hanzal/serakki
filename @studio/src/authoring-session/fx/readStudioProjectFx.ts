import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { readProjectFx } from "~studio/project-authoring/fx/readProjectFx";

/** Uses the mounted Project or admits direct-entry source without publishing it. */
export const readStudioProjectFx = Effect.fn("readStudioProjectFx")(function* (projectId: string) {
	const mounted = yield* Atom.get(StudioProjectAtom(projectId));
	return (
		mounted ??
		(yield* readProjectFx({
			projectId,
		}))
	);
});
