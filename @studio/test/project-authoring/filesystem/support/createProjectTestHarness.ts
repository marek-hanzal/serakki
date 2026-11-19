import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, FileSystem } from "effect";

import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import { createFilesystemStudioProjectRepositoryFx } from "~studio/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";
import { persistProjectFixtureFx } from "./persistProjectFixtureFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

/** Owns one temporary user-data catalog, its managed roots, and external test folders. */
export const createProjectTestHarness = async (temporaryPrefix: string) => {
	const temporaryDirectory = await mkdtemp(join(tmpdir(), temporaryPrefix));
	const catalogPath = join(temporaryDirectory, "user-data", "projects.json");
	const projectsRoot = join(temporaryDirectory, "user-data", "projects");
	const openRepositories = new Set<OwnedStudioProjectRepository>();
	let externalSequence = 0;

	const openRepository = async (fileSystem?: FileSystem.FileSystem) => {
		const createRepositoryFx = createFilesystemStudioProjectRepositoryFx({
			catalogPath,
			projectsRoot,
		});
		const repository = await Effect.runPromise(
			(fileSystem === undefined
				? createRepositoryFx
				: createRepositoryFx.pipe(Effect.provideService(FileSystem.FileSystem, fileSystem))
			).pipe(Effect.provide(TestNodeServicesLayer)),
		);
		openRepositories.add(repository);
		return repository;
	};
	const closeRepository = async (repository: OwnedStudioProjectRepository) => {
		await Effect.runPromise(repository.closeFx);
		openRepositories.delete(repository);
	};

	return {
		temporaryDirectory,
		catalogPath,
		projectsRoot,
		openRepository,
		closeRepository,
		createProject: (repository: OwnedStudioProjectRepository, projectId = "project-one") =>
			Effect.runPromise(
				repository.createProjectFx({
					version: parseVersionFn(studioTestPayload.version),
					config: {
						...studioTestPayload.config,
						meta: {
							...studioTestPayload.config.meta,
							id: projectId,
						},
					},
					resources: studioTestPayload.resources,
				}),
			),
		createExternalProject: async (projectId = studioTestPayload.config.meta.id) => {
			externalSequence += 1;
			const root = join(temporaryDirectory, `external-${externalSequence}`);
			await Effect.runPromise(
				persistProjectFixtureFx({
					root,
					next: {
						version: parseVersionFn(studioTestPayload.version),
						revision: 1,
						config: {
							...studioTestPayload.config,
							meta: {
								...studioTestPayload.config.meta,
								id: projectId,
							},
						},
						resources: studioTestPayload.resources,
					},
				}).pipe(Effect.provide(TestNodeServicesLayer)),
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
