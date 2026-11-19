import { timeConditions } from "~test/condition/support/timeConditions";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";
import {
	StudioTestUids,
	studioTestConfig,
} from "~test/project-authoring/support/studioTestPayload";

export const studioNotesTestProject: ProjectPayloadSchema.Type = {
	projectId: "project-one",
	title: studioTestConfig.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: 1,
	resources: [
		{
			uid: 402,
			title: "asset-water",
			type: "artwork",
			size: 0,
			version: "1",
		},
		{
			uid: 403,
			title: "asset-wood",
			type: "artwork",
			size: 0,
			version: "1",
		},
	],
	config: prepareGameConfigFn({
		...studioTestConfig,
		meta: {
			...studioTestConfig.meta,
			id: "project-one",
			title: studioTestConfig.meta.title,
		},
		items: {
			102: {
				...studioTestConfig.items[StudioTestUids.water],
				uid: 102,
				...timeConditions({
					daytime: 2001,
					daytimeRuleSet: 2002,
					nighttime: 2003,
					nighttimeRuleSet: 2004,
				}),
				title: "Timber",
			},
			101: {
				...studioTestConfig.items[StudioTestUids.water],
				title: "Renamed Water",
			},
		},
	}),
};

import { createNoteCommandAtomsFx } from "~studio/project-note/fx/createNoteCommandAtomsFx";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { UnavailableStudioProjectRepository } from "~test/support/createTestRendererRuntime";

import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { createTestStudioProjectHostFx } from "~test/support/fx/createTestStudioProjectHostFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";

export const routeParamFn = (params: unknown, key: string): string => {
	if (typeof params !== "object" || params === null) throw new Error("Missing route params.");
	const value: unknown = Reflect.get(params, key);
	if (typeof value !== "string" && typeof value !== "number")
		throw new Error(`Missing route param: ${key}`);
	return String(value);
};

type StudioNotesTestState = {
	beforeCreateFn: (() => Promise<void>) | undefined;
	beforeUpdateFn: (() => Promise<void>) | undefined;
	createFailures: number;
	listFailures: number;
	nextNote: number;
	notes: NoteSchema.Type[];
};

export const studioNotesTestState: StudioNotesTestState = {
	beforeCreateFn: undefined,
	beforeUpdateFn: undefined,
	createFailures: 0,
	listFailures: 0,
	nextNote: 2,
	notes: [
		{
			noteId: 20001,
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
	ProjectRepository.Service,
	"listNotesFx" | "createNoteFx" | "updateNoteFx" | "deleteNoteFx"
> = {
	listNotesFx: () =>
		Effect.suspend(() => {
			if (studioNotesTestState.listFailures === 0)
				return Effect.succeed(studioNotesTestState.notes);
			studioNotesTestState.listFailures -= 1;
			return Effect.fail(
				new ProjectRepositoryError({
					operation: "list-notes",
					message: "Notes could not be loaded.",
				}),
			);
		}),
	createNoteFx: ({ projectId, content, itemUids, resourceUids }) =>
		Effect.promise(() => studioNotesTestState.beforeCreateFn?.() ?? Promise.resolve()).pipe(
			Effect.andThen(
				Effect.try({
					try: () => {
						if (studioNotesTestState.createFailures > 0) {
							studioNotesTestState.createFailures -= 1;
							throw new Error("Note could not be saved.");
						}
						const note = {
							noteId: 20000 + studioNotesTestState.nextNote++,
							projectId,
							content,
							resourceUids: [
								...resourceUids,
							],
							itemUids: [
								...itemUids,
							],
							createdAtMs: studioNotesTestState.nextNote,
							updatedAtMs: studioNotesTestState.nextNote,
						};
						studioNotesTestState.notes = [
							note,
							...studioNotesTestState.notes,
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
		Effect.promise(() => studioNotesTestState.beforeUpdateFn?.() ?? Promise.resolve()).pipe(
			Effect.andThen(
				Effect.try({
					try: () => {
						const previous = studioNotesTestState.notes.find(
							(note) => note.noteId === noteId,
						);
						if (previous === undefined)
							throw new Error(`Studio note ${noteId} does not exist.`);
						if (previous.updatedAtMs !== expectedUpdatedAtMs)
							throw new ProjectRepositoryError({
								operation: "update-note",
								reason: "revision-conflict",
								message: `Studio note ${noteId} changed after it was read.`,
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
								studioNotesTestState.nextNote++,
								...studioNotesTestState.notes.map((note) => note.updatedAtMs + 1),
							),
						};
						studioNotesTestState.notes = [
							updated,
							...studioNotesTestState.notes.filter((note) => note.noteId !== noteId),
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
				const previous = studioNotesTestState.notes.find((note) => note.noteId === noteId);
				if (previous === undefined)
					throw new Error(`Studio note ${noteId} does not exist.`);
				if (previous.updatedAtMs !== expectedUpdatedAtMs)
					throw new Error(`Studio note ${noteId} changed after it was read.`);
				studioNotesTestState.notes = studioNotesTestState.notes.filter(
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

export const StudioNotesTestCommandAtoms = Effect.runSync(
	createNoteCommandAtomsFx(
		Atom.runtime(
			Layer.mergeAll(
				Layer.succeed(ProjectRepository, {
					...UnavailableStudioProjectRepository,
					...repository,
				}),
				Layer.effect(
					StudioProjectHost,
					createTestStudioProjectHostFx(() => readTestRendererApiFn().studio),
				),
			),
		),
	),
);
