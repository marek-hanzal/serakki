import { projectNotesUpdateFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectItemsUpsertFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectResourcesReplaceFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectConfigFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectReadFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectNotesListFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectListFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectResourcesDeleteFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectResourcesMetadataFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectItemsDeleteFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectNotesDeleteFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectNotesCreateFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectDeleteFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectCreateFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectIdleFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { projectPersistenceStatusFn } from "~/project-authoring/serverfn/ProjectDataServerFns";
import { Effect } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import {
	ProjectCommitPayloadSchema,
	ProjectPayloadSchema,
} from "~/project-authoring/schema/ProjectPayloadSchema";
import { NoteSchema } from "~/project-note/schema/NoteSchema";
import { ProjectPersistenceStatusSchema } from "~/project-authoring/schema/ProjectPersistenceStatusSchema";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
/** Creates the HTTP project capability; availability remains a separate host query. */
export const createHttpProjectRepositoryFx = Effect.gen(function* () {
	const connection = yield* BackendConnection;
	const callFx = <Value, Parsed>(
		operation: ProjectRepositoryOperation,
		callFn: () => Promise<EditorProjectTransport.Result<Value>>,
		parseFn: (value: Value) => Parsed,
	) =>
		invokeProjectTransportFx({
			operation,
			callFn,
			parseFn,
			readyFx: connection.readyFx,
			requestMessage: "The editor HTTP request failed.",
			responseMessage: "The editor HTTP response is invalid.",
		});
	const admission = yield* ProjectWriteAdmission;
	const writeFx = <Value>(
		operation: ProjectRepositoryOperation,
		effect: Effect.Effect<Value, ProjectRepositoryError, never>,
	) => admission.admitWriteFx(operation, effect);
	return {
		awaitIdleFx: callFx(
			"await-idle",
			() =>
				projectIdleFn({
					fetch: connection.fetchFn,
				}),
			() => undefined,
		),
		createProjectFx: (request) =>
			writeFx(
				"create-project",
				callFx(
					"create-project",
					() =>
						projectCreateFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectPayloadSchema.parse,
				),
			),
		deleteProjectFx: (projectId) =>
			writeFx(
				"delete-project",
				callFx(
					"delete-project",
					() =>
						projectDeleteFn({
							fetch: connection.fetchFn,
							data: {
								projectId,
							},
						}),
					() => undefined,
				),
			),
		createNoteFx: (request) =>
			writeFx(
				"create-note",
				callFx(
					"create-note",
					() =>
						projectNotesCreateFn({
							fetch: connection.fetchFn,
							data: {
								...request,
								itemUids: [
									...request.itemUids,
								],
								resourceUids: [
									...request.resourceUids,
								],
							},
						}),
					(value) => {
						const note = NoteSchema.parse(value);
						if (note.projectId !== request.projectId)
							throw new Error(
								"Editor note project identity does not match the request.",
							);
						return note;
					},
				),
			),
		deleteNoteFx: (request) =>
			writeFx(
				"delete-note",
				callFx(
					"delete-note",
					() =>
						projectNotesDeleteFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					() => undefined,
				),
			),
		deleteItemFx: (request) =>
			writeFx(
				"delete-item",
				callFx(
					"delete-item",
					() =>
						projectItemsDeleteFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectCommitPayloadSchema.parse,
				),
			),
		saveResourceMetadataFx: (request) =>
			writeFx(
				"save-resource-metadata",
				callFx(
					"save-resource-metadata",
					() =>
						projectResourcesMetadataFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectPayloadSchema.parse,
				),
			),
		deleteResourceFx: (request) =>
			writeFx(
				"delete-resource",
				callFx(
					"delete-resource",
					() =>
						projectResourcesDeleteFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectPayloadSchema.parse,
				),
			),
		listProjectsFx: callFx(
			"list-projects",
			() =>
				projectListFn({
					fetch: connection.fetchFn,
				}),
			(value) => ProjectCandidateSchema.array().parse(value),
		),
		listNotesFx: (projectId) =>
			callFx(
				"list-notes",
				() =>
					projectNotesListFn({
						fetch: connection.fetchFn,
						data: {
							projectId,
						},
					}),
				(value) => {
					const notes = NoteSchema.array().parse(value);
					if (notes.some((note) => note.projectId !== projectId))
						throw new Error("Editor note stream identity does not match the request.");
					return notes;
				},
			),
		readProjectFx: (projectId) =>
			callFx(
				"read-project",
				() =>
					projectReadFn({
						fetch: connection.fetchFn,
						data: {
							projectId,
						},
					}),
				(value) => (value === null ? null : ProjectPayloadSchema.parse(value)),
			),
		readPersistenceStatusFx: (projectId) =>
			callFx(
				"read-persistence-status",
				() =>
					projectPersistenceStatusFn({
						fetch: connection.fetchFn,
						data: {
							projectId,
						},
					}),
				(value) => ProjectPersistenceStatusSchema.nullable().parse(value),
			),
		replaceConfigFx: (request) =>
			writeFx(
				"replace-config",
				callFx(
					"replace-config",
					() =>
						projectConfigFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectCommitPayloadSchema.parse,
				),
			),
		replaceResourceFx: (request) =>
			writeFx(
				"replace-resource",
				callFx(
					"replace-resource",
					() =>
						projectResourcesReplaceFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectPayloadSchema.parse,
				),
			),
		upsertItemFx: (request) =>
			writeFx(
				"upsert-item",
				callFx(
					"upsert-item",
					() =>
						projectItemsUpsertFn({
							fetch: connection.fetchFn,
							data: request,
						}),
					ProjectCommitPayloadSchema.parse,
				),
			),
		updateNoteFx: (request) =>
			writeFx(
				"update-note",
				callFx(
					"update-note",
					() =>
						projectNotesUpdateFn({
							fetch: connection.fetchFn,
							data: {
								...request,
								itemUids: [
									...request.itemUids,
								],
								resourceUids: [
									...request.resourceUids,
								],
							},
						}),
					(value) => {
						const note = NoteSchema.parse(value);
						if (note.projectId !== request.projectId || note.noteId !== request.noteId)
							throw new Error("Editor note identity does not match the request.");
						return note;
					},
				),
			),
	} satisfies ProjectRepositoryService;
});
