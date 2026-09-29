import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { Effect } from "effect";
import { vi } from "vitest";

import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";

export const editorProjectIpcDescriptor = {
	projectId: "project-one",
	title: editorTestPayload.config.meta.title,
	version: parseVersionFn(editorTestPayload.version),
	createdAtMs: 1,
	updatedAtMs: 2,
};

export const editorProjectIpcCommit = {
	...editorProjectIpcDescriptor,
	previousRevision: 0,
	revision: 1,
	config: prepareGameConfigFn(editorTestPayload.config),
};

export const editorProjectIpcProject = {
	...editorProjectIpcDescriptor,
	revision: editorProjectIpcCommit.revision,
	config: editorProjectIpcCommit.config,
	resources: editorTestResources,
};

export const editorProjectIpcBuild = {
	version: formatVersionFn(editorProjectIpcProject.version),
	projectId: editorProjectIpcProject.projectId,
	revision: editorProjectIpcProject.revision,
	contentHash: "a".repeat(64),
	size: 3,
	diagnostics: [],
};

export const editorProjectIpcNote = {
	noteId: "note-one",
	projectId: editorProjectIpcProject.projectId,
	content: "A project note",
	itemUids: [],
	resourceUids: [],
	createdAtMs: 4,
	updatedAtMs: 4,
};

/** Creates one explicit repository spy for the editor-project IPC boundary. */
export const createEditorProjectIpcRepository = (): OwnedEditorProjectRepository => ({
	awaitIdleFx: Effect.void,
	readProjectSnapshotFx: () => Effect.die("Unexpected conditional native snapshot read."),
	readResourceLocationFx: () => Effect.die("Unexpected resource location read."),
	saveBuildVersionFx: vi.fn(({ version }) => Effect.succeed(version)),
	buildProjectFx: vi.fn(() => Effect.succeed(editorProjectIpcBuild)),
	createProjectFx: vi.fn(() => Effect.succeed(editorProjectIpcProject)),
	importSerapackFileFx: vi.fn(() => Effect.succeed(editorProjectIpcProject)),
	dismissInvalidProjectFx: vi.fn(() => Effect.void),
	deleteProjectFx: vi.fn(() => Effect.void),
	createNoteFx: vi.fn(({ projectId, content, itemUids, resourceUids }) =>
		Effect.succeed({
			...editorProjectIpcNote,
			projectId,
			content,
			itemUids: [
				...itemUids,
			],
			resourceUids: [
				...resourceUids,
			],
		}),
	),
	deleteNoteFx: vi.fn(() => Effect.void),
	deleteItemFx: vi.fn(() => Effect.succeed(editorProjectIpcCommit)),
	saveResourceMetadataFx: vi.fn(() => Effect.succeed(editorProjectIpcProject)),
	deleteResourceFx: vi.fn(() => Effect.succeed(editorProjectIpcProject)),
	optimizeResourcesFx: vi.fn(({ onProgressFn }) =>
		Effect.sync(() =>
			onProgressFn?.({
				completedResourceCount: 1,
				phase: "optimizing",
				totalResourceCount: 2,
			}),
		).pipe(
			Effect.as({
				optimizedResourceCount: 0,
				originalBytes: 0,
				optimizedBytes: 0,
				processedResourceCount: 2,
				project: editorProjectIpcProject,
			}),
		),
	),
	listProjectsFx: Effect.succeed([
		{
			type: "valid" as const,
			ownership: "managed" as const,
			project: editorProjectIpcDescriptor,
		},
	]),
	listNotesFx: vi.fn(() =>
		Effect.succeed([
			editorProjectIpcNote,
		]),
	),
	openProjectFx: vi.fn(() => Effect.succeed(editorProjectIpcProject)),
	readProjectFx: vi.fn(() => Effect.succeed(editorProjectIpcProject)),
	withProjectBuildPathFx: vi.fn((_request, useFx) =>
		useFx("/editor/project-one/build/project-one.serapack"),
	),
	readProjectRootFx: vi.fn(() => Effect.succeed("/editor/project-one")),
	refreshProjectFx: vi.fn(() => Effect.succeed(editorProjectIpcProject)),
	replaceConfigFx: vi.fn(() => Effect.succeed(editorProjectIpcCommit)),
	replaceResourceFx: vi.fn(() => Effect.succeed(editorProjectIpcProject)),
	upsertItemFx: vi.fn(() => Effect.succeed(editorProjectIpcCommit)),
	upsertResourceFilesFx: vi.fn(() => Effect.succeed(editorProjectIpcProject)),
	updateNoteFx: vi.fn(({ projectId, noteId, content, itemUids, resourceUids }) =>
		Effect.succeed({
			...editorProjectIpcNote,
			projectId,
			noteId,
			content,
			itemUids: [
				...itemUids,
			],
			resourceUids: [
				...resourceUids,
			],
			updatedAtMs: 5,
		}),
	),
	closeFx: Effect.void,
});
