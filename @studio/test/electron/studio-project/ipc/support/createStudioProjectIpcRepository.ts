import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { Effect } from "effect";
import { vi } from "vitest";

import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

export const studioProjectIpcDescriptor = {
	projectId: "project-one",
	title: studioTestPayload.config.meta.title,
	version: parseVersionFn(studioTestPayload.version),
	createdAtMs: 1,
	updatedAtMs: 2,
};

export const studioProjectIpcCommit = {
	...studioProjectIpcDescriptor,
	previousRevision: 0,
	revision: 1,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
};

export const studioProjectIpcProject = {
	...studioProjectIpcDescriptor,
	revision: studioProjectIpcCommit.revision,
	config: studioProjectIpcCommit.config,
	resources: studioTestResources,
};

const compiledBuildConfig = compileGameConfigFn(
	serializeGameConfigFn(studioProjectIpcProject.config),
);
export const studioProjectIpcBuild = {
	version: formatVersionFn(studioProjectIpcProject.version),
	projectId: studioProjectIpcProject.projectId,
	revision: studioProjectIpcProject.revision,
	contentHash: "a".repeat(64),
	size: 3,
	diagnostics: [],
	pack: {
		projectId: studioProjectIpcProject.projectId,
		version: formatVersionFn(studioProjectIpcProject.version),
		serakki: studioTestPayload.serakki,
		projectRevision: studioProjectIpcProject.revision,
		config: {
			...compiledBuildConfig,
			meta: {
				...studioProjectIpcProject.config.meta,
				id: studioProjectIpcProject.projectId,
			},
		},
	},
	resources: studioProjectIpcProject.resources.map(
		({ uid, type, title, size, version, pack }) => ({
			uid,
			type,
			title,
			size: pack?.size ?? size,
			version: pack?.version ?? version,
			hash: "b".repeat(64),
		}),
	),
};

export const studioProjectIpcNote = {
	noteId: 7001,
	projectId: studioProjectIpcProject.projectId,
	content: "A project note",
	itemUids: [],
	resourceUids: [],
	createdAtMs: 4,
	updatedAtMs: 4,
};

/** Creates one explicit repository spy for the studio-project IPC boundary. */
export const createStudioProjectIpcRepository = (): OwnedStudioProjectRepository => ({
	awaitIdleFx: Effect.void,
	awaitProjectIdleFx: () => Effect.void,
	writeProjectSnapshotFx: () => Effect.die("Unexpected native publication write."),
	readProjectSnapshotFx: () => Effect.die("Unexpected conditional native snapshot read."),
	readResourceLocationFx: () => Effect.die("Unexpected resource location read."),
	saveBuildVersionFx: vi.fn(({ version }) => Effect.succeed(version)),
	buildProjectFx: vi.fn(() => Effect.succeed(studioProjectIpcBuild)),
	createProjectFx: vi.fn(() => Effect.succeed(studioProjectIpcProject)),
	dismissInvalidProjectFx: vi.fn(() => Effect.void),
	deleteProjectFx: vi.fn(() => Effect.void),
	createNoteFx: vi.fn(({ projectId, content, itemUids, resourceUids }) =>
		Effect.succeed({
			...studioProjectIpcNote,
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
	deleteItemFx: vi.fn(() => Effect.succeed(studioProjectIpcCommit)),
	saveResourceMetadataFx: vi.fn(() => Effect.succeed(studioProjectIpcProject)),
	deleteResourceFx: vi.fn(() => Effect.succeed(studioProjectIpcProject)),
	deleteResourcesFx: vi.fn(() => Effect.succeed(studioProjectIpcProject)),
	listProjectsFx: Effect.succeed([
		{
			type: "valid" as const,
			ownership: "managed" as const,
			project: studioProjectIpcDescriptor,
		},
	]),
	listNotesFx: vi.fn(() =>
		Effect.succeed([
			studioProjectIpcNote,
		]),
	),
	openProjectFx: vi.fn(() => Effect.succeed(studioProjectIpcProject)),
	readProjectFx: vi.fn(() => Effect.succeed(studioProjectIpcProject)),
	withProjectBuildPathFx: vi.fn((_request, useFx) =>
		useFx("/studio/project-one/build/project-one.directory"),
	),
	readProjectRootFx: vi.fn(() => Effect.succeed("/studio/project-one")),
	refreshProjectFx: vi.fn(() =>
		Effect.succeed({
			project: studioProjectIpcProject,
			token: "refresh-token",
		}),
	),
	replaceConfigFx: vi.fn(() => Effect.succeed(studioProjectIpcCommit)),
	replaceResourceFx: vi.fn(() => Effect.succeed(studioProjectIpcProject)),
	upsertItemFx: vi.fn(() => Effect.succeed(studioProjectIpcCommit)),
	upsertResourceFilesFx: vi.fn(() => Effect.succeed(studioProjectIpcProject)),
	updateNoteFx: vi.fn(({ projectId, noteId, content, itemUids, resourceUids }) =>
		Effect.succeed({
			...studioProjectIpcNote,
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
