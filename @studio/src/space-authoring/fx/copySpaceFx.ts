import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";
import { Effect } from "effect";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import { copySpaceFn } from "~studio/space-authoring/fn/copySpaceFn";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";

/** Copies the addressed canonical Space with a fresh unoccupied identity and revision-pinned persistence. */
export const copySpaceFx = Effect.fn("copySpaceFx")(function* (
	project: ProjectPayloadSchema.Type,
	spaceUid: number,
) {
	const config = serializeGameConfigFn(project.config);
	const space = config.spaces.find((entry) => entry.uid === spaceUid);
	if (space === undefined)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: "Space not found.",
			}),
		);
	const copy = copySpaceFn(
		space,
		yield* allocateProjectUidFx(
			new Set(
				readProjectOwnedUidsFn(
					project.config,
					project.resources.map(({ uid }) => uid),
				),
			),
		),
	);
	yield* saveProjectConfigFx({
		projectId: project.projectId,
		expectedRevision: project.revision,
		config: {
			...config,
			spaces: [
				...config.spaces,
				copy,
			],
		},
	});
	return copy.uid;
});
