import { createProjectRequestValidationHookFn } from "~/project-authoring/http/ProjectRequestValidationHook";
import { zValidator } from "@hono/zod-validator";
import { Effect } from "effect";
import { Hono } from "hono";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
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
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import {
	ProjectRepository,
	type ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";

export namespace ProjectDataApi {
	export interface Repository
		extends ProjectRepositoryService,
			Pick<OwnedEditorProjectRepository, "refreshProjectFx"> {}
	export interface Backend {
		readonly ownership:
			| {
					readonly type: "ready";
					readonly repository: Repository;
			  }
			| {
					readonly type: "unavailable";
					readonly message: string;
			  };
		readonly diagnostics: Pick<DiagnosticLog, "writeApplicationFx">;
		readonly runPromiseFn: <Value>(
			effect: Effect.Effect<Value, never, never>,
		) => Promise<Value>;
		readonly awaitIdleFx: Effect.Effect<void, ProjectRepositoryError>;
		readonly notifyProjectChangedFn: (
			projectId: string,
			excludeClientId?: string,
			excludeGeneration?: string,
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
const validateRequestFn = <Schema extends z.ZodType>(
	operation: ProjectRepositoryOperation,
	schema: Schema,
) => {
	const hookFn = createProjectRequestValidationHookFn<ProjectDataApi.Env>(operation);
	return zValidator<Schema, "json", ProjectDataApi.Env, string, typeof hookFn>(
		"json",
		schema,
		hookFn,
	);
};
/** Finite project data operations depend only on repository capabilities. */
export const ProjectDataApi = new Hono<ProjectDataApi.Env>()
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
	});
