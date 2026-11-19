import { Effect } from "effect";
import { readStudioProjectFx } from "~studio/authoring-session/fx/readStudioProjectFx";
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";

/** New-entity routes use the mounted Project, with normal source admission on direct entry. */
export const createStudioUidFx = Effect.fn("createStudioUidFx")(function* (projectId: string) {
	const project = yield* readStudioProjectFx(projectId);
	return yield* allocateProjectUidFx(
		new Set(
			readProjectOwnedUidsFn(
				project.config,
				project.resources.map(({ uid }) => uid),
			),
		),
	);
});
