import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, FileSystem } from "effect";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { createFilesystemEditorProjectRepositoryFx } from "~/project-authoring/filesystem/fx/createFilesystemEditorProjectRepositoryFx";
import { writeProjectFilesFx } from "~/project-authoring/filesystem/fx/writeProjectFilesFx";
import { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";

/** Owns one temporary user-data catalog, its managed roots, and external test folders. */
export const createProjectTestHarness = async (temporaryPrefix: string) => {
	const temporaryDirectory = await mkdtemp(join(tmpdir(), temporaryPrefix));
	const catalogPath = join(temporaryDirectory, "user-data", "projects.json");
	const projectsRoot = join(temporaryDirectory, "user-data", "projects");
	const openRepositories = new Set<OwnedEditorProjectRepository>();
	let externalSequence = 0;

	const openRepository = async (fileSystem?: FileSystem.FileSystem) => {
		const createRepositoryFx = createFilesystemEditorProjectRepositoryFx({
			catalogPath,
			projectsRoot,
		});
		const repository = await Effect.runPromise(
			(fileSystem === undefined
				? createRepositoryFx
				: createRepositoryFx.pipe(Effect.provideService(FileSystem.FileSystem, fileSystem))
			).pipe(Effect.provide(NodeServices.layer)),
		);
		openRepositories.add(repository);
		return repository;
	};
	const closeRepository = async (repository: OwnedEditorProjectRepository) => {
		await Effect.runPromise(repository.closeFx);
		openRepositories.delete(repository);
	};

	return {
		temporaryDirectory,
		catalogPath,
		projectsRoot,
		openRepository,
		closeRepository,
		createProject: (repository: OwnedEditorProjectRepository, projectId = "project-one") =>
			Effect.runPromise(
				repository.createProjectFx({
					version: parseVersionFn(editorTestPayload.version),
					config: {
						...editorTestPayload.config,
						meta: {
							...editorTestPayload.config.meta,
							id: projectId,
						},
					},
					resources: editorTestPayload.resources,
				}),
			),
		createExternalProject: async (projectId = editorTestPayload.config.meta.id) => {
			externalSequence += 1;
			const root = join(temporaryDirectory, `external-${externalSequence}`);
			await Effect.runPromise(
				writeProjectFilesFx({
					root,
					next: {
						serapack: parseVersionFn(editorTestPayload.version),
						marker: GameProjectManifestSchema.parse({
							serakki: SerakkiAppVersion,
							revision: 1,
						}),
						config: {
							...editorTestPayload.config,
							meta: {
								...editorTestPayload.config.meta,
								id: projectId,
							},
						},
						resources: editorTestPayload.resources,
					},
				}).pipe(Effect.provide(NodeServices.layer)),
			);
			return root;
		},
		close: async () => {
			for (const repository of openRepositories) await closeRepository(repository);
			await rm(temporaryDirectory, {
				force: true,
				recursive: true,
			});
		},
	};
};

export type ProjectTestHarness = Awaited<ReturnType<typeof createProjectTestHarness>>;
