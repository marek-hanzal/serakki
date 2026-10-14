import { stat } from "node:fs/promises";
import { zValidator } from "@hono/zod-validator";
import { Effect, type Semaphore, type FileSystem, type Path } from "effect";
import { withEditorResourceUploadsFx } from "~/resource-authoring/fx/withEditorResourceUploadsFx";
import { JsonIdSchema } from "~/resource-delivery/schema/JsonIdSchema";
import { Hono, type Context } from "hono";
import { z } from "zod";

import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { NoteContentSchema, NoteSchema } from "~/project-note/schema/NoteSchema";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";
import { executeEditorProjectRepositoryFx } from "~/project-authoring/fx/executeEditorProjectRepositoryFx";
import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectResourceMetadataReplacementSchema } from "~/project-authoring/schema/ProjectResourceReplacementSchema";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import type { Project } from "~/project-authoring/type/Project";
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
				readonly project: Project;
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
const refreshSchema = projectIdSchema.extend({
	allowProjectIdChange: z.boolean(),
});
const itemSchema = projectIdSchema.extend({
	expectedRevision: revisionSchema.optional(),
	item: ItemSchema,
});
const deleteItemSchema = projectIdSchema.extend({
	expectedRevision: revisionSchema,
	itemUid: IdSchema,
	force: z.boolean(),
});
const resourceSchema = projectIdSchema.extend({
	expectedRevision: revisionSchema,
	resourceUid: IdSchema,
});
const resourceMetadataSchema = resourceSchema.extend({
	title: ResourceMetadataSchema.shape.title,
});
const replaceResourceSchema = resourceSchema.extend({
	resource: ProjectResourceMetadataReplacementSchema,
});
const configSchema = projectIdSchema.extend({
	expectedRevision: revisionSchema,
	config: GameConfigSchema,
});
const buildSchema = projectIdSchema.extend({
	reuseCurrent: z.boolean().optional(),
});
const buildVersionSchema = projectIdSchema.extend({
	version: VersionPartsSchema,
});
const createNoteSchema = projectIdSchema.extend({
	content: NoteContentSchema,
	itemUids: NoteSchema.shape.itemUids.readonly(),
	resourceUids: NoteSchema.shape.resourceUids.readonly(),
});
const deleteNoteSchema = projectIdSchema.extend({
	noteId: IdSchema,
	expectedUpdatedAtMs: NoteSchema.shape.updatedAtMs,
});
const updateNoteSchema = deleteNoteSchema.extend({
	content: NoteContentSchema,
	itemUids: NoteSchema.shape.itemUids.readonly(),
	resourceUids: NoteSchema.shape.resourceUids.readonly(),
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

const requestValidationHookFn =
	(operation: ProjectRepositoryOperation) =>
	async (
		result:
			| {
					readonly success: true;
			  }
			| {
					readonly success: false;
					readonly error: unknown;
			  },
		c: Context<ProjectApi.Env>,
	) => {
		if (result.success) return;
		const backend = c.get("projectBackend");
		const failure = await backend.runPromiseFn(
			executeEditorProjectRepositoryFx(
				operation,
				backend.ownership,
				backend.diagnostics,
				Effect.fail(
					new ProjectRepositoryError({
						operation,
						message: "The editor project request is invalid.",
						cause: result.error,
					}),
				),
				() => Effect.void,
			),
		);
		if (failure.type === "failure") return c.json(failure);
	};
const validateRequestFn = <Schema extends z.ZodType>(
	operation: ProjectRepositoryOperation,
	schema: Schema,
) => {
	const hookFn = requestValidationHookFn(operation);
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
	const hookFn = requestValidationHookFn(operation);
	return zValidator<Schema, "query", ProjectApi.Env, string, typeof hookFn>(
		"query",
		schema,
		hookFn,
	);
};

/** Explicit project HTTP operations use the process-owned repository, never IPC or request-local stores. */
export const ProjectApi = new Hono<ProjectApi.Env>()
	.get("/status", (c) => {
		const ownership = c.get("projectBackend").ownership;
		return c.json(
			ownership.type === "ready"
				? {
						type: "ready" as const,
					}
				: {
						type: "unavailable" as const,
						message: ownership.message,
					},
		);
	})
	.post("/idle", async (c) => {
		const backend = c.get("projectBackend");
		return c.json(
			await backend.runPromiseFn(
				backend.awaitIdleFx.pipe(
					Effect.match({
						onFailure: (error) => ({
							type: "failure" as const,
							error: {
								operation: error.operation,
								message: error.message,
							},
						}),
						onSuccess: () => ({
							type: "success" as const,
							value: null,
						}),
					}),
				),
			),
		);
	})
	.post("/list", async (c) => {
		const backend = c.get("projectBackend");
		return c.json(
			await backend.runPromiseFn(
				executeEditorProjectRepositoryFx(
					"list-projects",
					backend.ownership,
					backend.diagnostics,
					Effect.void,
					(repo) => repo.listProjectsFx,
				),
			),
		);
	})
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
	.post("/read", validateRequestFn("read-project", projectIdSchema), async (c) => {
		const backend = c.get("projectBackend");
		const { projectId } = c.req.valid("json");
		return c.json(
			await backend.runPromiseFn(
				executeEditorProjectRepositoryFx(
					"read-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(projectId),
					(repo, id) =>
						repo
							.readProjectFx(id)
							.pipe(
								Effect.map((project) =>
									project === null ? null : serializeProjectFn(project),
								),
							),
				),
			),
		);
	})
	.post("/create", validateRequestFn("create-project", projectIdSchema), async (c) => {
		const backend = c.get("projectBackend");
		const { projectId } = c.req.valid("json");
		const result = await backend.runPromiseFn(
			executeEditorProjectRepositoryFx(
				"create-project",
				backend.ownership,
				backend.diagnostics,
				Effect.succeed(projectId),
				(repo, id) =>
					createFreshProjectFx(id).pipe(
						Effect.provideService(ProjectRepository, repo),
						Effect.map(serializeProjectFn),
						Effect.mapError((cause) =>
							cause instanceof ProjectRepositoryError
								? cause
								: new ProjectRepositoryError({
										operation: "create-project",
										message: "The Editor project could not be created.",
										cause,
									}),
						),
					),
			),
		);
		if (result.type === "success")
			backend.notifyProjectChangedFn(projectId, c.get("clientId"), c.get("clientGeneration"));
		return c.json(result);
	})
	.post("/delete", validateRequestFn("delete-project", projectIdSchema), async (c) => {
		const backend = c.get("projectBackend");
		const { projectId } = c.req.valid("json");
		const result = await backend.runPromiseFn(
			executeEditorProjectRepositoryFx(
				"delete-project",
				backend.ownership,
				backend.diagnostics,
				Effect.succeed(projectId),
				(repo, id) => repo.deleteProjectFx(id).pipe(Effect.as(null)),
			),
		);
		if (result.type === "success")
			backend.notifyProjectChangedFn(projectId, c.get("clientId"), c.get("clientGeneration"));
		return c.json(result);
	})
	.post("/refresh", validateRequestFn("refresh-project", refreshSchema), async (c) => {
		const backend = c.get("projectBackend");
		const request = c.req.valid("json");
		return c.json(
			await backend.runPromiseFn(
				executeEditorProjectRepositoryFx(
					"refresh-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo
							.refreshProjectFx(props.projectId, props)
							.pipe(Effect.map(serializeProjectFn)),
				),
			),
		);
	})
	.post("/config", validateRequestFn("replace-config", configSchema), async (c) => {
		const backend = c.get("projectBackend");
		const request = c.req.valid("json");
		const result = await backend.runPromiseFn(
			executeEditorProjectRepositoryFx(
				"replace-config",
				backend.ownership,
				backend.diagnostics,
				Effect.succeed(request),
				(repo, props) => repo.replaceConfigFx(props).pipe(Effect.map(serializeProjectFn)),
			),
		);
		if (result.type === "success") {
			backend.notifyProjectChangedFn(
				request.projectId,
				c.get("clientId"),
				c.get("clientGeneration"),
			);
			if (result.value.projectId !== request.projectId)
				backend.notifyProjectChangedFn(
					result.value.projectId,
					c.get("clientId"),
					c.get("clientGeneration"),
				);
		}
		return c.json(result);
	})
	.post("/items/upsert", validateRequestFn("upsert-item", itemSchema), async (c) => {
		const backend = c.get("projectBackend");
		const request = c.req.valid("json");
		const result = await backend.runPromiseFn(
			executeEditorProjectRepositoryFx(
				"upsert-item",
				backend.ownership,
				backend.diagnostics,
				Effect.succeed(request),
				(repo, props) => repo.upsertItemFx(props).pipe(Effect.map(serializeProjectFn)),
			),
		);
		if (result.type === "success")
			backend.notifyProjectChangedFn(
				request.projectId,
				c.get("clientId"),
				c.get("clientGeneration"),
			);
		return c.json(result);
	})
	.post("/items/delete", validateRequestFn("delete-item", deleteItemSchema), async (c) => {
		const backend = c.get("projectBackend");
		const request = c.req.valid("json");
		const result = await backend.runPromiseFn(
			executeEditorProjectRepositoryFx(
				"delete-item",
				backend.ownership,
				backend.diagnostics,
				Effect.succeed(request),
				(repo, props) => repo.deleteItemFx(props).pipe(Effect.map(serializeProjectFn)),
			),
		);
		if (result.type === "success")
			backend.notifyProjectChangedFn(
				request.projectId,
				c.get("clientId"),
				c.get("clientGeneration"),
			);
		return c.json(result);
	})
	.post(
		"/resources/metadata",
		validateRequestFn("save-resource-metadata", resourceMetadataSchema),
		async (c) => {
			const backend = c.get("projectBackend");
			const request = c.req.valid("json");
			const result = await backend.runPromiseFn(
				executeEditorProjectRepositoryFx(
					"save-resource-metadata",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo.saveResourceMetadataFx(props).pipe(Effect.map(serializeProjectFn)),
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
	.post("/resources/delete", validateRequestFn("delete-resource", resourceSchema), async (c) => {
		const backend = c.get("projectBackend");
		const request = c.req.valid("json");
		const result = await backend.runPromiseFn(
			executeEditorProjectRepositoryFx(
				"delete-resource",
				backend.ownership,
				backend.diagnostics,
				Effect.succeed(request),
				(repo, props) => repo.deleteResourceFx(props).pipe(Effect.map(serializeProjectFn)),
			),
		);
		if (result.type === "success")
			backend.notifyProjectChangedFn(
				request.projectId,
				c.get("clientId"),
				c.get("clientGeneration"),
			);
		return c.json(result);
	})
	.post(
		"/resources/replace",
		validateRequestFn("replace-resource", replaceResourceSchema),
		async (c) => {
			const backend = c.get("projectBackend");
			const request = c.req.valid("json");
			const result = await backend.runPromiseFn(
				executeEditorProjectRepositoryFx(
					"replace-resource",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo.replaceResourceFx(props).pipe(Effect.map(serializeProjectFn)),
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
	.post("/notes/list", validateRequestFn("list-notes", projectIdSchema), async (c) => {
		const backend = c.get("projectBackend");
		const { projectId } = c.req.valid("json");
		return c.json(
			await backend.runPromiseFn(
				executeEditorProjectRepositoryFx(
					"list-notes",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(projectId),
					(repo, id) => repo.listNotesFx(id),
				),
			),
		);
	})
	.post("/notes/create", validateRequestFn("create-note", createNoteSchema), async (c) => {
		const backend = c.get("projectBackend");
		const request = c.req.valid("json");
		const result = await backend.runPromiseFn(
			executeEditorProjectRepositoryFx(
				"create-note",
				backend.ownership,
				backend.diagnostics,
				Effect.succeed(request),
				(repo, props) => repo.createNoteFx(props),
			),
		);
		if (result.type === "success")
			backend.notifyProjectChangedFn(
				request.projectId,
				c.get("clientId"),
				c.get("clientGeneration"),
			);
		return c.json(result);
	})
	.post("/notes/update", validateRequestFn("update-note", updateNoteSchema), async (c) => {
		const backend = c.get("projectBackend");
		const request = c.req.valid("json");
		const result = await backend.runPromiseFn(
			executeEditorProjectRepositoryFx(
				"update-note",
				backend.ownership,
				backend.diagnostics,
				Effect.succeed(request),
				(repo, props) => repo.updateNoteFx(props),
			),
		);
		if (result.type === "success")
			backend.notifyProjectChangedFn(
				request.projectId,
				c.get("clientId"),
				c.get("clientGeneration"),
			);
		return c.json(result);
	})
	.post("/notes/delete", validateRequestFn("delete-note", deleteNoteSchema), async (c) => {
		const backend = c.get("projectBackend");
		const request = c.req.valid("json");
		const result = await backend.runPromiseFn(
			executeEditorProjectRepositoryFx(
				"delete-note",
				backend.ownership,
				backend.diagnostics,
				Effect.succeed(request),
				(repo, props) => repo.deleteNoteFx(props).pipe(Effect.as(null)),
			),
		);
		if (result.type === "success")
			backend.notifyProjectChangedFn(
				request.projectId,
				c.get("clientId"),
				c.get("clientGeneration"),
			);
		return c.json(result);
	})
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
