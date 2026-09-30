import { Effect } from "effect";
import { z } from "zod";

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
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NoteSchema } from "~/project-note/schema/NoteSchema";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";

const parseCommitFn = (candidate: unknown) => ProjectCommitPayloadSchema.parse(candidate);
const parseProjectFn = (candidate: unknown) => ProjectPayloadSchema.parse(candidate);
const optimizeResourcesResultSchema = z
	.object({
		optimizedResourceCount: z.number().int().nonnegative(),
		originalBytes: z.number().int().nonnegative(),
		optimizedBytes: z.number().int().nonnegative(),
		processedResourceCount: z.number().int().nonnegative(),
		project: ProjectPayloadSchema,
	})
	.strict();
const optimizeResourcesProgressSchema = z
	.object({
		completedResourceCount: z.number().int().nonnegative(),
		expectedRevision: z.number().int().nonnegative(),
		phase: z.enum([
			"optimizing",
			"saving",
		]),
		projectId: IdSchema,
		totalResourceCount: z.number().int().nonnegative(),
	})
	.strict();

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
		| "onOptimizeResourcesProgressFn"
		| "optimizeResourcesFn"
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
			optimizeResourcesFx: ({ onProgressFn, ...request }) =>
				writeFx(
					"optimize-resources",
					Effect.acquireUseRelease(
						Effect.sync(() =>
							onProgressFn === undefined
								? undefined
								: readApiFn().onOptimizeResourcesProgressFn((progress) => {
										const parsed =
											optimizeResourcesProgressSchema.safeParse(progress);
										if (!parsed.success) return;
										if (
											parsed.data.projectId === request.projectId &&
											parsed.data.expectedRevision ===
												request.expectedRevision
										)
											onProgressFn({
												completedResourceCount:
													parsed.data.completedResourceCount,
												phase: parsed.data.phase,
												totalResourceCount: parsed.data.totalResourceCount,
											});
									}),
						),
						() =>
							callFx(
								"optimize-resources",
								() => readApiFn().optimizeResourcesFn(request),
								(value) => optimizeResourcesResultSchema.parse(value),
							),
						(unsubscribeFn) => Effect.sync(() => unsubscribeFn?.()),
					),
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
