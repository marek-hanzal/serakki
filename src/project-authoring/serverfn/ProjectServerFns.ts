import { localApplicationMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { z } from "zod";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { executeEditorProjectRepositoryFx } from "~/project-authoring/fx/executeEditorProjectRepositoryFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/ApplicationBackend";
import { runLocalBackendFn } from "~/application-backend/server/runLocalBackendFn";
const projectIdSchema = z
	.object({
		projectId: IdSchema,
	})
	.strict();
const revisionSchema = z.number().int().nonnegative();
const buildSchema = projectIdSchema.extend({
	reuseCurrent: z.boolean().optional(),
});
const buildVersionSchema = projectIdSchema.extend({
	version: VersionPartsSchema,
});
const optimizeSchema = projectIdSchema.extend({
	expectedRevision: revisionSchema,
	resourceUids: IdSchema.array()
		.min(1)
		.refine((ids) => new Set(ids).size === ids.length, {
			message: "Resource IDs must be unique.",
		})
		.readonly(),
	type: z.literal("sfx"),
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
export const projectResourcesOptimizeFn = createServerFn({
	method: "POST",
})
	.validator(optimizeSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"optimize-resources",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo
							.optimizeResourcesFx({
								...props,
								onProgressFn: (progress) =>
									backend.publishOptimizationProgressFn(
										backendRequest.clientId,
										{
											...progress,
											expectedRevision: props.expectedRevision,
											projectId: props.projectId,
										},
										backendRequest.clientGeneration,
									),
							})
							.pipe(
								Effect.map((result) => ({
									...result,
									project: serializeProjectFn(result.project),
								})),
							),
				);
				if (result.type === "success")
					backend.notifyProjectChangedFn(
						request.projectId,
						backendRequest.clientId,
						backendRequest.clientGeneration,
					);
				return result;
			}),
			{
				events: true,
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
