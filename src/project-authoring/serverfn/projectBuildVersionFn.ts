import { ProjectBuildIdSchema } from "~/project-authoring/schema/ProjectBuildIdSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { executeEditorProjectRepositoryFx } from "~/project-authoring/fx/executeEditorProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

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
				return yield* executeEditorProjectRepositoryFx(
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
