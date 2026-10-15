import { Effect } from "effect";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { readTemplateDeleteBlockersFn } from "~/template-authoring/fn/readTemplateDeleteBlockersFn";

/** Rejects referenced templates before the canonical revision-pinned replacement. */
export const deleteTemplateFx = Effect.fn("deleteTemplateFx")(function* (
	project: ProjectPayloadSchema.Type,
	templateUid: string,
) {
	if (readTemplateDeleteBlockersFn(project.config, templateUid).length > 0)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: "This template is still in use.",
			}),
		);
	yield* saveProjectConfigFx({
		projectId: project.projectId,
		expectedRevision: project.revision,
		config: {
			...serializeGameConfigFn(project.config),
			templates: (project.config.templates ?? []).filter(
				(entry) => entry.uid !== templateUid,
			),
		},
	});
});
