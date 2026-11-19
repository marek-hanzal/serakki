import { ProjectBuildIdSchema } from "~studio/project-authoring/schema/ProjectBuildIdSchema";
import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { z } from "zod";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";

const buildSchema = ProjectBuildIdSchema.extend({
	reuseCurrent: z.boolean().optional(),
});

export const projectBuildFn = createServerFn({
	method: "POST",
})
	.validator(buildSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const backend = yield* ProjectBackend;
				const mcp = yield* StudioMcpBackend;
				return yield* executeStudioProjectRepositoryFx(
					"build-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(data),
					(repo, props) => {
						const buildFx = repo.buildProjectFx(props);
						return props.reuseCurrent === true
							? buildFx
							: mcp.ownership.captureBuildFx(props.projectId, buildFx);
					},
				);
			}),
			{
				events: false,
				settle: true,
			},
		),
	);
