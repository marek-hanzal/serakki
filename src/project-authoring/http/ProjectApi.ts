import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createProjectRequestValidationHookFn } from "~/project-authoring/http/ProjectRequestValidationHook";
import { ProjectDataApi } from "~/project-authoring/http/ProjectDataApi";
import { stat } from "node:fs/promises";
import { zValidator } from "@hono/zod-validator";
import { Effect, type Semaphore, type FileSystem, type Path } from "effect";
import { withEditorResourceUploadsFx } from "~/resource-authoring/fx/withEditorResourceUploadsFx";
import { JsonIdSchema } from "~/resource-delivery/schema/JsonIdSchema";
import { Hono } from "hono";
import { z } from "zod";

import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";
import { executeEditorProjectRepositoryFx } from "~/project-authoring/fx/executeEditorProjectRepositoryFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";

import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";

export namespace ProjectApi {
	export interface Backend {
		readonly ownership: EditorProjectServiceOwnership;
		readonly diagnostics: Pick<DiagnosticLog, "writeApplicationFx">;
		readonly runPromiseFn: <Value>(
			effect: Effect.Effect<Value, never, FileSystem.FileSystem | Path.Path>,
		) => Promise<Value>;
		readonly awaitIdleFx: Effect.Effect<void, ProjectRepositoryError>;
		readonly sourceTransfers: Semaphore.Semaphore;
		readonly importResourcesFx: (
			request: EditorProjectTransport.ImportResourcesRequest,
		) => Effect.Effect<
			{
				readonly project: ProjectPayloadSchema.Type;
				readonly resourceUids: ReadonlyArray<string>;
			},
			ProjectRepositoryError
		>;
		readonly notifyProjectChangedFn: (
			projectId: string,
			excludeClientId?: string,
			excludeGeneration?: string,
		) => void;
		readonly publishOptimizationProgressFn: (
			clientId: string,
			progress: EditorProjectTransport.OptimizeResourcesProgress,
			clientGeneration?: string,
		) => void;
	}
	export interface Env {
		readonly Variables: {
			readonly projectBackend: Backend;
			readonly clientId: string;
			readonly clientGeneration: string | undefined;
		};
	}
}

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
const importResourcesSchema = z
	.object({
		projectId: JsonIdSchema,
		type: ResourceTypeSchema,
	})
	.strict();
const replaceResourceFileSchema = z
	.object({
		projectId: JsonIdSchema,
		resourceUid: JsonIdSchema,
		expectedRevision: z.coerce.number().int().nonnegative(),
		title: ResourceMetadataSchema.shape.title,
		type: z.enum([
			"artwork",
			"image",
		]),
	})
	.strict();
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

const validateRequestFn = <Schema extends z.ZodType>(
	operation: ProjectRepositoryOperation,
	schema: Schema,
) => {
	const hookFn = createProjectRequestValidationHookFn<ProjectApi.Env>(operation);
	return zValidator<Schema, "json", ProjectApi.Env, string, typeof hookFn>(
		"json",
		schema,
		hookFn,
	);
};
const validateUploadRequestFn = <Schema extends z.ZodType>(
	operation: ProjectRepositoryOperation,
	schema: Schema,
) => {
	const hookFn = createProjectRequestValidationHookFn<ProjectApi.Env>(operation);
	return zValidator<Schema, "query", ProjectApi.Env, string, typeof hookFn>(
		"query",
		schema,
		hookFn,
	);
};

/** Desktop composition adds native resource transfer and build capabilities. */
export const ProjectApi = new Hono<ProjectApi.Env>()
	.route("/", ProjectDataApi)
	.post(
		"/dismiss",
		validateRequestFn(
			"dismiss-invalid-project",
			z
				.object({
					root: z.string().min(1),
				})
				.strict(),
		),
		async (c) => {
			const backend = c.get("projectBackend");
			const request = c.req.valid("json");
			return c.json(
				await backend.runPromiseFn(
					executeEditorProjectRepositoryFx(
						"dismiss-invalid-project",
						backend.ownership,
						backend.diagnostics,
						Effect.succeed(request),
						(repo, props) =>
							repo.dismissInvalidProjectFx(props.root).pipe(Effect.as(null)),
					),
				),
			);
		},
	)
	.post(
		"/resources/import",
		validateUploadRequestFn("upsert-resource", importResourcesSchema),
		async (c) => {
			const backend = c.get("projectBackend");
			const request = c.req.valid("query");
			const result = await backend.runPromiseFn(
				executeEditorProjectRepositoryFx(
					"upsert-resource",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(_repo, props) =>
						backend.sourceTransfers.withPermits(1)(
							withEditorResourceUploadsFx({
								request: c.req.raw,
								operation: "upsert-resource",
								useFx: (files) =>
									backend
										.importResourcesFx({
											...props,
											files,
										})
										.pipe(
											Effect.map((result) => ({
												...result,
												project: serializeProjectFn(result.project),
											})),
										),
							}),
						),
				),
			);
			if (result.type === "success")
				backend.notifyProjectChangedFn(
					request.projectId,
					c.get("clientId"),
					c.get("clientGeneration"),
				);
			return c.json(result);
		},
	)
	.post(
		"/resources/replace-file",
		validateUploadRequestFn("replace-resource", replaceResourceFileSchema),
		async (c) => {
			const backend = c.get("projectBackend");
			const request = c.req.valid("query");
			const result = await backend.runPromiseFn(
				executeEditorProjectRepositoryFx(
					"replace-resource",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						backend.sourceTransfers.withPermits(1)(
							withEditorResourceUploadsFx({
								request: c.req.raw,
								operation: "replace-resource",
								useFx: (files) =>
									Effect.gen(function* () {
										const file = files[0];
										if (file === undefined || files.length !== 1)
											return yield* Effect.fail(
												new ProjectRepositoryError({
													operation: "replace-resource",
													message:
														"Select exactly one replacement resource.",
												}),
											);
										const metadata = yield* Effect.tryPromise({
											try: () => stat(file.path),
											catch: (cause) =>
												new ProjectRepositoryError({
													operation: "replace-resource",
													message:
														"The uploaded resource could not be inspected.",
													cause,
												}),
										});
										const project = yield* repo.replaceResourceFx({
											projectId: props.projectId,
											expectedRevision: props.expectedRevision,
											resourceUid: props.resourceUid,
											resource: {
												uid: props.resourceUid,
												type: props.type,
												title: props.title,
												path: file.path,
												size: metadata.size,
											},
										});
										return serializeProjectFn(project);
									}),
							}),
						),
				),
			);
			if (result.type === "success")
				backend.notifyProjectChangedFn(
					request.projectId,
					c.get("clientId"),
					c.get("clientGeneration"),
				);
			return c.json(result);
		},
	)
	.post(
		"/resources/optimize",
		validateRequestFn("optimize-resources", optimizeSchema),
		async (c) => {
			const backend = c.get("projectBackend");
			const request = c.req.valid("json");
			const result = await backend.runPromiseFn(
				executeEditorProjectRepositoryFx(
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
										c.get("clientId"),
										{
											...progress,
											expectedRevision: props.expectedRevision,
											projectId: props.projectId,
										},
										c.get("clientGeneration"),
									),
							})
							.pipe(
								Effect.map((result) => ({
									...result,
									project: serializeProjectFn(result.project),
								})),
							),
				),
			);
			if (result.type === "success")
				backend.notifyProjectChangedFn(
					request.projectId,
					c.get("clientId"),
					c.get("clientGeneration"),
				);
			return c.json(result);
		},
	)
	.post("/build", validateRequestFn("build-project", buildSchema), async (c) => {
		const backend = c.get("projectBackend");
		const request = c.req.valid("json");
		return c.json(
			await backend.runPromiseFn(
				executeEditorProjectRepositoryFx(
					"build-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.buildProjectFx(props),
				),
			),
		);
	})
	.post(
		"/build/version",
		validateRequestFn("save-build-version", buildVersionSchema),
		async (c) => {
			const backend = c.get("projectBackend");
			const request = c.req.valid("json");
			return c.json(
				await backend.runPromiseFn(
					executeEditorProjectRepositoryFx(
						"save-build-version",
						backend.ownership,
						backend.diagnostics,
						Effect.succeed(request),
						(repo, props) => repo.saveBuildVersionFx(props),
					),
				),
			);
		},
	);
export type ProjectApi = typeof ProjectApi;
