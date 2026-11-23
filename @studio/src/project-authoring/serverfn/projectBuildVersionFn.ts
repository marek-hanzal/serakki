import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";
import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";

const buildVersionSchema = ProjectDataIdSchema.extend({
	version: VersionPartsSchema,
});

export const projectBuildVersionFn = createServerFn({
	method: "POST",
})
	.validator(buildVersionSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			executeStudioProjectRepositoryFx("save-build-version", (repo) =>
				repo.saveBuildVersionFx(data),
			),
			{
				events: false,
				settle: true,
			},
		),
	);
