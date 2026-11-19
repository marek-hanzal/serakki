import { Effect } from "effect";

import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";
import { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import { invokeProjectTransportFx } from "~studio/project-authoring/fx/invokeProjectTransportFx";

const callFx = <Value, Parsed>(
	operation: ProjectRepositoryOperation,
	callFn: () => Promise<StudioProjectTransport.Result<Value>>,
	parseFn: (value: Value) => Parsed,
) =>
	invokeProjectTransportFx({
		callFn,
		operation,
		parseFn,
		requestMessage: "The Studio IPC request failed.",
		responseMessage: "The Studio IPC response is invalid.",
	});

/** Creates an infallible renderer proxy; Studio availability is queried separately. */
export const createTestProjectRepositoryFx = (
	readApiFn: () => Pick<
		TestRendererApi.Api["studio"],
		| "awaitIdleFn"
		| "createNoteFn"
		| "createProjectFn"
		| "deleteItemFn"
		| "deleteNoteFn"
		| "deleteProjectFn"
		| "deleteResourceFn"
		| "listNotesFn"
		| "listProjectsFn"
		| "readProjectFn"
		| "replaceConfigFn"
		| "replaceResourceFn"
		| "saveResourceMetadataFn"
		| "updateNoteFn"
		| "upsertItemFn"
	>,
) =>
	Effect.gen(function* () {
		const admission = yield* ProjectWriteAdmission;
		const writeFx = <Value>(
			operation: ProjectRepositoryOperation,
			effect: Effect.Effect<Value, ProjectRepositoryError, never>,
		) => admission.admitWriteFx(operation, effect);
		return {
			awaitIdleFx: callFx(
				"await-idle",
				() => readApiFn().awaitIdleFn(),
				() => undefined,
			),
			awaitProjectIdleFx: (projectId) =>
				callFx(
					"await-idle",
					() => readApiFn().awaitIdleFn(projectId),
					() => undefined,
				),
			createProjectFx: (request) =>
				writeFx(
					"create-project",
					callFx(
						"create-project",
						() => readApiFn().createProjectFn(request.config.meta.id),
						ProjectPayloadSchema.parse,
					),
				),
			deleteProjectFx: (projectId) =>
				writeFx(
					"delete-project",
					callFx(
						"delete-project",
						() => readApiFn().deleteProjectFn(projectId),
						() => undefined,
					),
				),
			createNoteFx: (request) =>
				writeFx(
					"create-note",
					callFx(
						"create-note",
						() => readApiFn().createNoteFn(request),
						(value) => {
							const note = NoteSchema.parse(value);
							if (note.projectId !== request.projectId)
								throw new Error(
									"Studio note project identity does not match the request.",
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
						() => readApiFn().deleteNoteFn(request),
						() => undefined,
					),
				),
			deleteItemFx: (request) =>
				writeFx(
					"delete-item",
					callFx(
						"delete-item",
						() => readApiFn().deleteItemFn(request),
						ProjectCommitPayloadSchema.parse,
					),
				),
			saveResourceMetadataFx: (request) =>
				writeFx(
					"save-resource-metadata",
					callFx(
						"save-resource-metadata",
						() => readApiFn().saveResourceMetadataFn(request),
						ProjectPayloadSchema.parse,
					),
				),
			deleteResourcesFx: () =>
				Effect.die("This test did not configure batch resource deletion."),
			deleteResourceFx: (request) =>
				writeFx(
					"delete-resource",
					callFx(
						"delete-resource",
						() => readApiFn().deleteResourceFn(request),
						ProjectPayloadSchema.parse,
					),
				),
			listProjectsFx: callFx(
				"list-projects",
				() => readApiFn().listProjectsFn(),
				(value) => ProjectCandidateSchema.array().parse(value),
			),
			listNotesFx: (projectId) =>
				callFx(
					"list-notes",
					() => readApiFn().listNotesFn(projectId),
					(value) => {
						const notes = NoteSchema.array().parse(value);
						if (notes.some((note) => note.projectId !== projectId))
							throw new Error(
								"Studio note stream identity does not match the request.",
							);
						return notes;
					},
				),
			readProjectFx: (projectId) =>
				callFx(
					"read-project",
					() => readApiFn().readProjectFn(projectId),
					(value) => (value === null ? null : ProjectPayloadSchema.parse(value)),
				),
			replaceConfigFx: (request) =>
				writeFx(
					"replace-config",
					callFx(
						"replace-config",
						() => readApiFn().replaceConfigFn(request),
						ProjectCommitPayloadSchema.parse,
					),
				),
			replaceResourceFx: (request) =>
				writeFx(
					"replace-resource",
					callFx(
						"replace-resource",
						() => readApiFn().replaceResourceFn(request),
						ProjectPayloadSchema.parse,
					),
				),
			upsertItemFx: (request) =>
				writeFx(
					"upsert-item",
					callFx(
						"upsert-item",
						() => readApiFn().upsertItemFn(request),
						ProjectCommitPayloadSchema.parse,
					),
				),
			updateNoteFx: (request) =>
				writeFx(
					"update-note",
					callFx(
						"update-note",
						() => readApiFn().updateNoteFn(request),
						(value) => {
							const note = NoteSchema.parse(value);
							if (
								note.projectId !== request.projectId ||
								note.noteId !== request.noteId
							)
								throw new Error("Studio note identity does not match the request.");
							return note;
						},
					),
				),
		} satisfies ProjectRepository.Service;
	});
