import { Effect } from "effect";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { copyTemplateFn } from "~/template-authoring/fn/copyTemplateFn";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";

/** Copies the addressed canonical template with host-owned entropy and revision-pinned persistence. */
export const copyTemplateFx = Effect.fn("copyTemplateFx")(function* (
	project: ProjectPayloadSchema.Type,
	templateUid: string,
) {
	const template = project.config.templates?.find((entry) => entry.uid === templateUid);
	if (template === undefined)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: "Template not found.",
			}),
		);
	const identityFx = yield* RuntimeIdentityFx;
	const copy = copyTemplateFn(template, yield* identityFx);
	yield* saveProjectConfigFx({
		projectId: project.projectId,
		expectedRevision: project.revision,
		config: {
			...serializeGameConfigFn(project.config),
			templates: [
				...(project.config.templates ?? []),
				copy,
			],
		},
	});
	return copy.uid;
});
