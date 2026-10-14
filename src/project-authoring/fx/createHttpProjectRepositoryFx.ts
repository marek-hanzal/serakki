import { Effect } from "effect";

import { hc } from "hono/client";
import type { ProjectApi } from "~/project-authoring/http/ProjectApi";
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
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";

/** Creates the HTTP project capability; availability remains a separate host query. */
export const createHttpProjectRepositoryFx = Effect.gen(function* () {
	const connection = yield* BackendConnection;
	const client = hc<ProjectApi>(`${connection.baseUrl}/projects`, {
		fetch: connection.fetchFn,
	});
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
			() => client.idle.$post().then((response) => response.json()),
			() => undefined,
		),
		createProjectFx: (request) =>
			writeFx(
				"create-project",
				callFx(
					"create-project",
					() =>
						client.create
							.$post({
								json: {
									projectId: request.config.meta.id,
								},
							})
							.then((response) => response.json()),
					ProjectPayloadSchema.parse,
				),
			),
		deleteProjectFx: (projectId) =>
			writeFx(
				"delete-project",
				callFx(
					"delete-project",
					() =>
						client.delete
							.$post({
								json: {
									projectId,
								},
							})
							.then((response) => response.json()),
					() => undefined,
				),
			),
		createNoteFx: (request) =>
			writeFx(
				"create-note",
				callFx(
					"create-note",
					() =>
						client.notes.create
							.$post({
								json: {
									...request,
									itemUids: [
										...request.itemUids,
									],
									resourceUids: [
										...request.resourceUids,
									],
								},
							})
							.then((response) => response.json()),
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
						client.notes.delete
							.$post({
								json: request,
							})
							.then((response) => response.json()),
					() => undefined,
				),
			),
		deleteItemFx: (request) =>
			writeFx(
				"delete-item",
				callFx(
					"delete-item",
					() =>
						client.items.delete
							.$post({
								json: request,
							})
							.then((response) => response.json()),
					ProjectCommitPayloadSchema.parse,
				),
			),
		saveResourceMetadataFx: (request) =>
			writeFx(
				"save-resource-metadata",
				callFx(
					"save-resource-metadata",
					() =>
						client.resources.metadata
							.$post({
								json: request,
							})
							.then((response) => response.json()),
					ProjectPayloadSchema.parse,
				),
			),
		deleteResourceFx: (request) =>
			writeFx(
				"delete-resource",
				callFx(
					"delete-resource",
					() =>
						client.resources.delete
							.$post({
								json: request,
							})
							.then((response) => response.json()),
					ProjectPayloadSchema.parse,
				),
			),
		listProjectsFx: callFx(
			"list-projects",
			() => client.list.$post().then((response) => response.json()),
			(value) => ProjectCandidateSchema.array().parse(value),
		),
		listNotesFx: (projectId) =>
			callFx(
				"list-notes",
				() =>
					client.notes.list
						.$post({
							json: {
								projectId,
							},
						})
						.then((response) => response.json()),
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
					client.read
						.$post({
							json: {
								projectId,
							},
						})
						.then((response) => response.json()),
				(value) => (value === null ? null : ProjectPayloadSchema.parse(value)),
			),
		replaceConfigFx: (request) =>
			writeFx(
				"replace-config",
				callFx(
					"replace-config",
					() =>
						client.config
							.$post({
								json: request,
							})
							.then((response) => response.json()),
					ProjectCommitPayloadSchema.parse,
				),
			),
		replaceResourceFx: (request) =>
			writeFx(
				"replace-resource",
				callFx(
					"replace-resource",
					() =>
						client.resources.replace
							.$post({
								json: request,
							})
							.then((response) => response.json()),
					ProjectPayloadSchema.parse,
				),
			),
		upsertItemFx: (request) =>
			writeFx(
				"upsert-item",
				callFx(
					"upsert-item",
					() =>
						client.items.upsert
							.$post({
								json: request,
							})
							.then((response) => response.json()),
					ProjectCommitPayloadSchema.parse,
				),
			),
		updateNoteFx: (request) =>
			writeFx(
				"update-note",
				callFx(
					"update-note",
					() =>
						client.notes.update
							.$post({
								json: {
									...request,
									itemUids: [
										...request.itemUids,
									],
									resourceUids: [
										...request.resourceUids,
									],
								},
							})
							.then((response) => response.json()),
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
