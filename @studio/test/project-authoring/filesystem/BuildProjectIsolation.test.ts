import { Effect } from "effect";
import { readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import { createProjectTestHarness } from "./support/createProjectTestHarness";

it("builds, verifies and refreshes a healthy project while another project's writes fail", async () => {
	const harness = await createProjectTestHarness("serakki-project-isolation-");
	try {
		const sourceRoot = await harness.createExternalProject("unavailable-project");
		const repository = await harness.openRepository();
		const unavailable = await Effect.runPromise(
			repository.openProjectFx({
				root: sourceRoot,
			}),
		);
		const { projectId } = await harness.createProject(repository, "healthy-project");
		const offlineRoot = `${sourceRoot}.offline`;
		await rename(sourceRoot, offlineRoot);
		const title = "Accepted before the folder returns.";
		await Effect.runPromise(
			repository.replaceConfigFx({
				projectId: unavailable.projectId,
				expectedRevision: unavailable.revision,
				config: serializeGameConfigFn({
					...unavailable.config,
					meta: {
						...unavailable.config.meta,
						title,
					},
				}),
			}),
		);
		await expect(
			Effect.runPromise(repository.awaitProjectIdleFx(unavailable.projectId)),
		).rejects.toMatchObject({
			operation: "await-idle",
		});

		const artifact = await Effect.runPromise(
			repository.buildProjectFx({
				projectId,
			}),
		);
		if (artifact.contentHash === undefined)
			throw new Error("Native Build has no content hash.");
		await expect(
			Effect.runPromise(
				repository.withProjectBuildPathFx(
					{
						projectId,
						contentHash: artifact.contentHash,
						expectedRevision: artifact.revision,
					},
					() => Effect.void,
				),
			),
		).resolves.toBeUndefined();
		await expect(
			Effect.runPromise(repository.refreshProjectFx(projectId)),
		).resolves.toMatchObject({
			project: {
				projectId,
			},
		});
		const readStatusFx = repository.readPersistenceStatusFx;
		if (readStatusFx === undefined) throw new Error("Missing persistence status.");
		expect(await Effect.runPromise(readStatusFx(unavailable.projectId))).toMatchObject({
			pending: true,
			error: expect.any(String),
		});

		await rename(offlineRoot, sourceRoot);
		await Effect.runPromise(repository.awaitProjectIdleFx(unavailable.projectId));
		const persisted = ProjectSchema.parse(
			JSON.parse(await readFile(join(sourceRoot, "project.json"), "utf8")),
		);
		expect(persisted.config.meta.title).toBe(title);
	} finally {
		await harness.close();
	}
});
