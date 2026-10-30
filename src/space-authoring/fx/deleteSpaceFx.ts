import { Effect } from "effect";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { readSpaceDeleteBlockersFn } from "~/space-authoring/fn/readSpaceDeleteBlockersFn";

/** Rejects referenced spaces before the canonical revision-pinned replacement. */
export const deleteSpaceFx = Effect.fn("deleteSpaceFx")(function* (
	project: ProjectPayloadSchema.Type,
	spaceUid: string,
) {
	if (readSpaceDeleteBlockersFn(project.config, spaceUid).length > 0)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: "This space is still in use.",
			}),
		);
	yield* saveProjectConfigFx({
		projectId: project.projectId,
		expectedRevision: project.revision,
		config: {
			...serializeGameConfigFn(project.config),
			spaces: (project.config.spaces ?? []).filter((entry) => entry.uid !== spaceUid),
		},
	});
});
