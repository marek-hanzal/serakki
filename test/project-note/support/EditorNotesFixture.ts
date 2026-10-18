import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

export const editorNotesTestProject: ProjectPayloadSchema.Type = {
	projectId: "project-one",
	title: "Notes test",
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: 1,
	resources: [
		{
			uid: "asset-water",
			title: "asset-water",
			type: "artwork",
			size: 0,
			version: "1",
		},
		{
			uid: "asset-wood",
			title: "asset-wood",
			type: "artwork",
			size: 0,
			version: "1",
		},
	],
	config: prepareGameConfigFn({
		...editorTestConfig,
		items: {
			wood: {
				...editorTestConfig.items.water,
				uid: "wood",
				title: "Timber",
			},
			water: {
				...editorTestConfig.items.water,
				title: "Renamed Water",
			},
		},
	}),
};

import { createNoteCommandAtomsFx } from "~/project-note/fx/createNoteCommandAtomsFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";
import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { createTestEditorProjectHostFx } from "~test/support/fx/createTestEditorProjectHostFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";

export const routeParamFn = (params: unknown, key: string): string => {
	if (typeof params !== "object" || params === null) throw new Error("Missing route params.");
	const value: unknown = Reflect.get(params, key);
	if (typeof value !== "string") throw new Error(`Missing route param: ${key}`);
	return value;
};

type EditorNotesTestState = {
	beforeCreateFn: (() => Promise<void>) | undefined;
	beforeUpdateFn: (() => Promise<void>) | undefined;
	createFailures: number;
	listFailures: number;
	nextNote: number;
	notes: NoteSchema.Type[];
};

export const editorNotesTestState: EditorNotesTestState = {
	beforeCreateFn: undefined,
	beforeUpdateFn: undefined,
	createFailures: 0,
	listFailures: 0,
	nextNote: 2,
	notes: [
		{
			noteId: "note-one",
			projectId: "project-one",
			content: "Existing note",
			itemUids: [],
			resourceUids: [],
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	],
};

const repository: Pick<
	ProjectRepositoryService,
	"listNotesFx" | "createNoteFx" | "updateNoteFx" | "deleteNoteFx"
> = {
	listNotesFx: () =>
		Effect.suspend(() => {
			if (editorNotesTestState.listFailures === 0)
				return Effect.succeed(editorNotesTestState.notes);
			editorNotesTestState.listFailures -= 1;
			return Effect.fail(
				new ProjectRepositoryError({
					operation: "list-notes",
					message: "Notes could not be loaded.",
				}),
			);
		}),
	createNoteFx: ({ projectId, content, itemUids, resourceUids }) =>
		Effect.promise(() => editorNotesTestState.beforeCreateFn?.() ?? Promise.resolve()).pipe(
			Effect.andThen(
				Effect.try({
					try: () => {
						if (editorNotesTestState.createFailures > 0) {
							editorNotesTestState.createFailures -= 1;
							throw new Error("Note could not be saved.");
						}
						const note = {
							noteId: `note-${editorNotesTestState.nextNote++}`,
							projectId,
							content,
							resourceUids: [
								...resourceUids,
							],
							itemUids: [
								...itemUids,
							],
							createdAtMs: editorNotesTestState.nextNote,
							updatedAtMs: editorNotesTestState.nextNote,
						};
						editorNotesTestState.notes = [
							note,
							...editorNotesTestState.notes,
						];
						return note;
					},
					catch: (cause) =>
						new ProjectRepositoryError({
							operation: "create-note",
							message: cause instanceof Error ? cause.message : String(cause),
							cause,
						}),
				}),
			),
		),
	updateNoteFx: ({ projectId, noteId, content, itemUids, resourceUids, expectedUpdatedAtMs }) =>
		Effect.promise(() => editorNotesTestState.beforeUpdateFn?.() ?? Promise.resolve()).pipe(
			Effect.andThen(
				Effect.try({
					try: () => {
						const previous = editorNotesTestState.notes.find(
							(note) => note.noteId === noteId,
						);
						if (previous === undefined)
							throw new Error(`Editor note ${noteId} does not exist.`);
						if (previous.updatedAtMs !== expectedUpdatedAtMs)
							throw new ProjectRepositoryError({
								operation: "update-note",
								reason: "revision-conflict",
								message: `Editor note ${noteId} changed after it was read.`,
							});
						const updated = {
							...previous,
							projectId,
							content,
							resourceUids: [
								...resourceUids,
							],
							itemUids: [
								...itemUids,
							],
							updatedAtMs: Math.max(
								editorNotesTestState.nextNote++,
								...editorNotesTestState.notes.map((note) => note.updatedAtMs + 1),
							),
						};
						editorNotesTestState.notes = [
							updated,
							...editorNotesTestState.notes.filter((note) => note.noteId !== noteId),
						];
						return updated;
					},
					catch: (cause) =>
						cause instanceof ProjectRepositoryError
							? cause
							: new ProjectRepositoryError({
									operation: "update-note",
									message: cause instanceof Error ? cause.message : String(cause),
									cause,
								}),
				}),
			),
		),
	deleteNoteFx: ({ noteId, expectedUpdatedAtMs }) =>
		Effect.try({
			try: () => {
				const previous = editorNotesTestState.notes.find((note) => note.noteId === noteId);
				if (previous === undefined)
					throw new Error(`Editor note ${noteId} does not exist.`);
				if (previous.updatedAtMs !== expectedUpdatedAtMs)
					throw new Error(`Editor note ${noteId} changed after it was read.`);
				editorNotesTestState.notes = editorNotesTestState.notes.filter(
					(note) => note.noteId !== noteId,
				);
			},
			catch: (cause) =>
				new ProjectRepositoryError({
					operation: "delete-note",
					message: cause instanceof Error ? cause.message : String(cause),
					cause,
				}),
		}),
};

export const EditorNotesTestCommandAtoms = Effect.runSync(
	createNoteCommandAtomsFx(
		Atom.runtime(
			Layer.mergeAll(
				Layer.succeed(ProjectRepository, {
					...UnavailableEditorProjectRepository,
					...repository,
				}),
				Layer.effect(
					EditorProjectHost,
					createTestEditorProjectHostFx(() => readTestRendererApiFn().editor),
				),
			),
		),
	),
);
