import { Effect } from "effect";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { EditorProjectTransport } from "~electron/contract/editor/EditorProjectTransport";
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
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";

const parseCommitFn = (candidate: unknown) => ProjectCommitPayloadSchema.parse(candidate);
const parseProjectFn = (candidate: unknown) => ProjectPayloadSchema.parse(candidate);
const callFx = <Value, Parsed>(
	operation: ProjectRepositoryOperation,
	callFn: () => Promise<EditorProjectTransport.Result<Value>>,
	parseFn: (value: Value) => Parsed,
) =>
	invokeProjectTransportFx({
		callFn,
		operation,
		parseFn,
		requestMessage: "The editor IPC request failed.",
		responseMessage: "The editor IPC response is invalid.",
	});

/** Creates an infallible renderer proxy; editor availability is queried separately. */
export const createElectronProjectRepositoryFx = (
	readApiFn: () => Pick<
		SerakkiElectronApi.Api["editor"],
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
			createProjectFx: (request) =>
				writeFx(
					"create-project",
					callFx(
						"create-project",
						() => readApiFn().createProjectFn(request.config.meta.id),
						parseProjectFn,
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
						() => readApiFn().deleteNoteFn(request),
						() => undefined,
					),
				),
			deleteItemFx: (request) =>
				writeFx(
					"delete-item",
					callFx("delete-item", () => readApiFn().deleteItemFn(request), parseCommitFn),
				),
			saveResourceMetadataFx: (request) =>
				writeFx(
					"save-resource-metadata",
					callFx(
						"save-resource-metadata",
						() => readApiFn().saveResourceMetadataFn(request),
						parseProjectFn,
					),
				),
			deleteResourceFx: (request) =>
				writeFx(
					"delete-resource",
					callFx(
						"delete-resource",
						() => readApiFn().deleteResourceFn(request),
						parseProjectFn,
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
								"Editor note stream identity does not match the request.",
							);
						return notes;
					},
				),
			readProjectFx: (projectId) =>
				callFx(
					"read-project",
					() => readApiFn().readProjectFn(projectId),
					(value) => (value === null ? null : parseProjectFn(value)),
				),
			replaceConfigFx: (request) =>
				writeFx(
					"replace-config",
					callFx(
						"replace-config",
						() => readApiFn().replaceConfigFn(request),
						parseCommitFn,
					),
				),
			replaceResourceFx: (request) =>
				writeFx(
					"replace-resource",
					callFx(
						"replace-resource",
						() => readApiFn().replaceResourceFn(request),
						parseProjectFn,
					),
				),
			upsertItemFx: (request) =>
				writeFx(
					"upsert-item",
					callFx("upsert-item", () => readApiFn().upsertItemFn(request), parseCommitFn),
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
								throw new Error("Editor note identity does not match the request.");
							return note;
						},
					),
				),
		} satisfies ProjectRepositoryService;
	});
