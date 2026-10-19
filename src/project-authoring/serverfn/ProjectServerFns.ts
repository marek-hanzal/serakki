import { localApplicationMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { z } from "zod";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { executeEditorProjectRepositoryFx } from "~/project-authoring/fx/executeEditorProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/server/runLocalBackendFn";
const projectIdSchema = z
	.object({
		projectId: IdSchema,
	})
	.strict();
const buildSchema = projectIdSchema.extend({
	reuseCurrent: z.boolean().optional(),
});
const buildVersionSchema = projectIdSchema.extend({
	version: VersionPartsSchema,
});
export const projectDismissFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				root: z.string().min(1),
			})
			.strict(),
	)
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
					"dismiss-invalid-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.dismissInvalidProjectFx(props.root).pipe(Effect.as(null)),
				);
			}),
			{
				events: false,
				settle: true,
			},
		),
	);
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
				const request = data;
				return yield* executeEditorProjectRepositoryFx(
					"build-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.buildProjectFx(props),
				);
			}),
			{
				events: false,
				settle: true,
			},
		),
	);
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
