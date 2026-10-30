import { Effect } from "effect";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { copySpaceFn } from "~/space-authoring/fn/copySpaceFn";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";

/** Copies the addressed canonical space with host-owned entropy and revision-pinned persistence. */
export const copySpaceFx = Effect.fn("copySpaceFx")(function* (
	project: ProjectPayloadSchema.Type,
	spaceUid: string,
) {
	const space = project.config.spaces?.find((entry) => entry.uid === spaceUid);
	if (space === undefined)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: "Space not found.",
			}),
		);
	const identityFx = yield* RuntimeIdentityFx;
	const copy = copySpaceFn(space, yield* identityFx);
	yield* saveProjectConfigFx({
		projectId: project.projectId,
		expectedRevision: project.revision,
		config: {
			...serializeGameConfigFn(project.config),
			spaces: [
				...(project.config.spaces ?? []),
				copy,
			],
		},
	});
	return copy.uid;
});
