import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import { Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { NoteContentSchema, NoteSchema } from "~/project-note/schema/NoteSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { executeEditorProjectRepositoryFx } from "~/project-authoring/fx/executeEditorProjectRepositoryFx";
import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectResourceMetadataReplacementSchema } from "~/project-authoring/schema/ProjectResourceReplacementSchema";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/ApplicationBackend";
import { runApplicationBackendFn } from "~/application-backend/server/runApplicationBackendFn";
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
export const projectStatusFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const ownership = (yield* ProjectDataBackend).ownership;
				return ownership.type === "ready"
					? {
							type: "ready" as const,
						}
					: {
							type: "unavailable" as const,
							message: ownership.message,
						};
			}),
			{
				settle: false,
				persistence: false,
			},
		),
	);
export const projectIdleFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backend = yield* ProjectDataBackend;
				return yield* backend.awaitIdleFx.pipe(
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
				);
			}),
			{
				settle: false,
				persistence: false,
			},
		),
	);
export const projectListFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backend = yield* ProjectDataBackend;
				return yield* executeEditorProjectRepositoryFx(
					"list-projects",
					backend.ownership,
					backend.diagnostics,
					Effect.void,
					(repo) => repo.listProjectsFx,
				);
			}),
			{
				settle: false,
			},
		),
	);
export const projectReadFn = createServerFn({
	method: "POST",
})
	.validator(projectIdSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backend = yield* ProjectDataBackend;
				const { projectId } = data;
				return yield* executeEditorProjectRepositoryFx(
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
				);
			}),
			{
				settle: false,
			},
		),
	);
export const projectCreateFn = createServerFn({
	method: "POST",
})
	.validator(projectIdSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const { projectId } = data;
				const result = yield* executeEditorProjectRepositoryFx(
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
				);
				if (result.type === "success")
					backend.notifyProjectChangedFn(
						projectId,
						backendRequest.clientId,
						backendRequest.clientGeneration,
					);
				return result;
			}),
			{
				settle: true,
			},
		),
	);
export const projectDeleteFn = createServerFn({
	method: "POST",
})
	.validator(projectIdSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const { projectId } = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"delete-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(projectId),
					(repo, id) => repo.deleteProjectFx(id).pipe(Effect.as(null)),
				);
				if (result.type === "success")
					backend.notifyProjectChangedFn(
						projectId,
						backendRequest.clientId,
						backendRequest.clientGeneration,
					);
				return result;
			}),
			{
				settle: true,
			},
		),
	);
export const projectRefreshFn = createServerFn({
	method: "POST",
})
	.validator(refreshSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backend = yield* ProjectDataBackend;
				const request = data;
				return yield* executeEditorProjectRepositoryFx(
					"refresh-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo
							.refreshProjectFx(props.projectId, props)
							.pipe(Effect.map(serializeProjectFn)),
				);
			}),
			{
				settle: true,
			},
		),
	);
export const projectConfigFn = createServerFn({
	method: "POST",
})
	.validator(configSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"replace-config",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo.replaceConfigFx(props).pipe(Effect.map(serializeProjectFn)),
				);
				if (result.type === "success") {
					backend.notifyProjectChangedFn(
						request.projectId,
						backendRequest.clientId,
						backendRequest.clientGeneration,
					);
					if (result.value.projectId !== request.projectId)
						backend.notifyProjectChangedFn(
							result.value.projectId,
							backendRequest.clientId,
							backendRequest.clientGeneration,
						);
				}
				return result;
			}),
			{
				settle: true,
			},
		),
	);
export const projectItemsUpsertFn = createServerFn({
	method: "POST",
})
	.validator(itemSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"upsert-item",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.upsertItemFx(props).pipe(Effect.map(serializeProjectFn)),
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
				settle: true,
			},
		),
	);
export const projectItemsDeleteFn = createServerFn({
	method: "POST",
})
	.validator(deleteItemSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"delete-item",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.deleteItemFx(props).pipe(Effect.map(serializeProjectFn)),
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
				settle: true,
			},
		),
	);
export const projectResourcesMetadataFn = createServerFn({
	method: "POST",
})
	.validator(resourceMetadataSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"save-resource-metadata",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo.saveResourceMetadataFx(props).pipe(Effect.map(serializeProjectFn)),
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
				settle: true,
			},
		),
	);
export const projectResourcesDeleteFn = createServerFn({
	method: "POST",
})
	.validator(resourceSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"delete-resource",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo.deleteResourceFx(props).pipe(Effect.map(serializeProjectFn)),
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
				settle: true,
			},
		),
	);
export const projectResourcesReplaceFn = createServerFn({
	method: "POST",
})
	.validator(replaceResourceSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"replace-resource",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo.replaceResourceFx(props).pipe(Effect.map(serializeProjectFn)),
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
				settle: true,
			},
		),
	);
export const projectNotesListFn = createServerFn({
	method: "POST",
})
	.validator(projectIdSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backend = yield* ProjectDataBackend;
				const { projectId } = data;
				return yield* executeEditorProjectRepositoryFx(
					"list-notes",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(projectId),
					(repo, id) => repo.listNotesFx(id),
				);
			}),
			{
				settle: false,
			},
		),
	);
export const projectNotesCreateFn = createServerFn({
	method: "POST",
})
	.validator(createNoteSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"create-note",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.createNoteFx(props),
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
				settle: true,
			},
		),
	);
export const projectNotesUpdateFn = createServerFn({
	method: "POST",
})
	.validator(updateNoteSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"update-note",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.updateNoteFx(props),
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
				settle: true,
			},
		),
	);
export const projectNotesDeleteFn = createServerFn({
	method: "POST",
})
	.validator(deleteNoteSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"delete-note",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.deleteNoteFx(props).pipe(Effect.as(null)),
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
				settle: true,
			},
		),
	);
