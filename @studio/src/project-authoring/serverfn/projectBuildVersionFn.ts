import { ProjectBuildIdSchema } from "~studio/project-authoring/schema/ProjectBuildIdSchema";
import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";

const buildVersionSchema = ProjectBuildIdSchema.extend({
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
			Effect.gen(function* () {
				const backend = yield* ProjectBackend;
				const request = data;
				return yield* executeStudioProjectRepositoryFx(
					"save-build-version",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.saveBuildVersionFx(props),
				);
			}),
			{
				events: false,
				settle: true,
			},
		),
	);
