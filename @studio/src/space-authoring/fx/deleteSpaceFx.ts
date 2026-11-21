import { Effect } from "effect";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { readSpaceDeleteBlockersFn } from "~studio/space-authoring/fn/readSpaceDeleteBlockersFn";

/** Rejects referenced spaces before the canonical revision-pinned replacement. */
export const deleteSpaceFx = Effect.fn("deleteSpaceFx")(function* (
	project: ProjectPayloadSchema.Type,
	spaceUid: number,
) {
	if (readSpaceDeleteBlockersFn(project.config, spaceUid).length > 0)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: "This space is still in use.",
			}),
		);
	const config = serializeGameConfigFn(project.config);
	yield* saveProjectConfigFx({
		projectId: project.projectId,
		expectedRevision: project.revision,
		config: {
			...config,
			spaces: config.spaces.filter((entry) => entry.uid !== spaceUid),
		},
	});
});
