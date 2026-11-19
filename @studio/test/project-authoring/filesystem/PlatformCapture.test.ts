import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Effect, FileSystem, Path } from "effect";
import { expect, it, vi } from "vitest";

import { createFilesystemStudioProjectRepositoryFx } from "~studio/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { createProjectTestHarness } from "./support/createProjectTestHarness";

it("retains the construction host for later Project reads and writes under another host", async () => {
	const harness = await createProjectTestHarness("serakki-project-platform-capture-");
	try {
		await Effect.runPromise(
			Effect.gen(function* () {
				const nativeFileSystem = yield* FileSystem.FileSystem;
				const nativePath = yield* Path.Path;
				const readA = vi.fn(nativeFileSystem.readFileString);
				const writeA = vi.fn(nativeFileSystem.writeFile);
				const joinA = vi.fn((...paths: string[]) => nativePath.join(...paths));
				const hostA = {
					fileSystem: {
						...nativeFileSystem,
						readFileString: readA,
						writeFile: writeA,
					},
					path: {
						...nativePath,
						join: joinA,
					},
				};
				const readB = vi.fn(nativeFileSystem.readFileString);
				const writeB = vi.fn(nativeFileSystem.writeFile);
				const joinB = vi.fn((...paths: string[]) => nativePath.join(...paths));
				const hostB = {
					fileSystem: {
						...nativeFileSystem,
						readFileString: readB,
						writeFile: writeB,
					},
					path: {
						...nativePath,
						join: joinB,
					},
				};
				const repository = yield* createFilesystemStudioProjectRepositoryFx({
					catalogPath: harness.catalogPath,
					projectsRoot: harness.projectsRoot,
				}).pipe(
					Effect.provideService(FileSystem.FileSystem, hostA.fileSystem),
					Effect.provideService(Path.Path, hostA.path),
				);
				readA.mockClear();
				writeA.mockClear();
				joinA.mockClear();
				yield* Effect.gen(function* () {
					const created = yield* repository.createProjectFx({
						version: parseVersionFn(studioTestPayload.version),
						config: studioTestPayload.config,
						resources: studioTestPayload.resources,
					});
					const saved = yield* repository.replaceConfigFx({
						projectId: created.projectId,
						expectedRevision: created.revision,
						config: serializeGameConfigFn({
							...created.config,
							meta: {
								...created.config.meta,
								title: "Captured host",
							},
						}),
					});
					const { project: refreshed } = yield* repository.refreshProjectFx(
						created.projectId,
					);
					expect(refreshed.title).toBe("Captured host");
					expect(refreshed.revision).toBe(saved.revision);
					expect(readA).toHaveBeenCalled();
					expect(writeA).toHaveBeenCalled();
					expect(joinA).toHaveBeenCalled();
					expect(readB).not.toHaveBeenCalled();
					expect(writeB).not.toHaveBeenCalled();
					expect(joinB).not.toHaveBeenCalled();
				}).pipe(
					Effect.provideService(FileSystem.FileSystem, hostB.fileSystem),
					Effect.provideService(Path.Path, hostB.path),
					Effect.ensuring(repository.closeFx),
				);
			}).pipe(Effect.provide(TestNodeServicesLayer)),
		);
	} finally {
		await harness.close();
	}
});
