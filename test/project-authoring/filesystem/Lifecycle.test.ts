import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";

import { access, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, PlatformError } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";
let harness: ProjectTestHarness;

const realPath = (root: string) =>
	Effect.runPromise(
		FileSystem.FileSystem.pipe(
			Effect.flatMap((fileSystem) => fileSystem.realPath(root)),
			Effect.provide(NodeServices.layer),
		),
	);

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-fs-project-");
});

afterEach(async () => harness.close());

describe("filesystem Studio project lifecycle", () => {
	it("does not expose a managed project before its complete root is published", async () => {
		const nodeFileSystem = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const fileSystem: FileSystem.FileSystem = {
			...nodeFileSystem,
			rename: (from, to) =>
				String(from).includes(".project-staging") &&
				!String(to).includes(".project-staging")
					? Effect.fail(
							PlatformError.systemError({
								_tag: "Unknown",
								module: "FileSystem",
								method: "rename",
								description: "injected project publication failure",
							}),
						)
					: nodeFileSystem.rename(from, to),
		};
		const repository = await harness.openRepository(fileSystem);
		await expect(
			Effect.runPromise(
				repository.createProjectFx({
					version: {
						major: 4,
						minor: 2,
					},
					config: studioTestPayload.config,
					resources: studioTestPayload.resources,
				}),
			),
		).rejects.toBeDefined();
		expect(await Effect.runPromise(repository.listProjectsFx)).toEqual([]);
		expect(
			(await readdir(harness.projectsRoot)).filter((name) => name !== ".projects.lock"),
		).toEqual([]);
	});

	it("reopens the exact managed Project snapshot through its encoded surrogate directory", async () => {
		const repository = await harness.openRepository();
		const created = await harness.createProject(repository, "managed.\ud800");
		const root = await Effect.runPromise(repository.readProjectRootFx(created.projectId));
		expect(root).toContain(harness.projectsRoot);
		expect(root).toContain("managed.%ED%A0%80-");
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.readProjectFx(created.projectId))).toEqual(created);
	});

	it("creates and deletes a managed project whose valid ID begins with two dots", async () => {
		const repository = await harness.openRepository();
		const created = await harness.createProject(repository, "..leading");
		const root = await Effect.runPromise(repository.readProjectRootFx(created.projectId));
		if (root === null) throw new Error("Managed project root missing.");
		expect(root).toContain("..leading-");

		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.readProjectFx(created.projectId))).toEqual(created);
		await Effect.runPromise(reopened.deleteProjectFx(created.projectId));
		await expect(access(root)).rejects.toBeDefined();
	});
	it("opens an external folder in place and unregisters it without deleting its files", async () => {
		const root = await harness.createExternalProject();
		const repository = await harness.openRepository();
		const opened = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);
		expect(await Effect.runPromise(repository.readProjectRootFx(opened.projectId))).toBe(
			await realPath(root),
		);
		await expect(access(join(root, ".gitignore"))).rejects.toBeDefined();

		await Effect.runPromise(repository.deleteProjectFx(opened.projectId));
		await expect(access(join(root, "project.json"))).resolves.toBeUndefined();
		await harness.closeRepository(repository);

		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([]);
	});

	it("ignores a catalog entry that claims an outside folder is managed", async () => {
		const root = await harness.createExternalProject();
		await mkdir(join(harness.temporaryDirectory, "user-data"), {
			recursive: true,
		});
		await writeFile(
			harness.catalogPath,
			JSON.stringify({
				projects: [
					{
						root: await realPath(root),
						ownership: "managed",
						createdAtMs: 1,
					},
				],
			}),
		);

		const repository = await harness.openRepository();
		expect(await Effect.runPromise(repository.listProjectsFx)).toEqual([]);
		await expect(access(join(root, "project.json"))).resolves.toBeUndefined();
		expect(JSON.parse(await readFile(harness.catalogPath, "utf8"))).toEqual({
			projects: [],
		});
	});

	it("keeps external disk edits hidden until the explicit hard refresh", async () => {
		const root = await harness.createExternalProject();
		const repository = await harness.openRepository();
		const opened = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);
		const gamePath = join(root, "project.json");
		const game = ProjectSchema.parse(JSON.parse(await readFile(gamePath, "utf8")));
		game.config.meta.id = "renamed-project";
		game.config.meta.title = "Changed outside the Studio";
		await writeFile(gamePath, `${JSON.stringify(game, null, "\t")}\n`);

		expect((await Effect.runPromise(repository.readProjectFx(opened.projectId)))?.title).toBe(
			opened.title,
		);
		expect(await Effect.runPromise(repository.listProjectsFx)).toEqual([
			{
				type: "valid",
				ownership: "external",
				project: expect.objectContaining({
					projectId: opened.projectId,
					title: opened.title,
				}),
			},
		]);
		const rejected = await Effect.runPromise(
			repository
				.refreshProjectFx(opened.projectId, {
					allowProjectIdChange: false,
				})
				.pipe(Effect.flip),
		);
		expect(rejected.operation).toBe("refresh-project");
		expect(await Effect.runPromise(repository.readProjectFx(opened.projectId))).toEqual(opened);
		expect(await Effect.runPromise(repository.readProjectFx("renamed-project"))).toBeNull();
		const refreshed = await Effect.runPromise(repository.refreshProjectFx(opened.projectId));
		expect(refreshed.projectId).toBe("renamed-project");
		expect(refreshed.title).toBe("Changed outside the Studio");
		expect(await Effect.runPromise(repository.readProjectFx(opened.projectId))).toBeNull();
		expect(
			(await Effect.runPromise(repository.readProjectFx(refreshed.projectId)))?.title,
		).toBe("Changed outside the Studio");
		expect(await Effect.runPromise(repository.readProjectRootFx(refreshed.projectId))).toBe(
			await realPath(root),
		);
		expect(
			(await Effect.runPromise(repository.readProjectFx(refreshed.projectId)))?.projectId,
		).toBe(refreshed.projectId);
	});

	it("rejects a second root with the same authored project ID", async () => {
		const firstRoot = await harness.createExternalProject("shared-project");
		const secondRoot = await harness.createExternalProject("shared-project");
		const repository = await harness.openRepository();
		const first = await Effect.runPromise(
			repository.openProjectFx({
				root: firstRoot,
			}),
		);

		await expect(
			Effect.runPromise(
				repository.openProjectFx({
					root: secondRoot,
				}),
			),
		).rejects.toThrow("already open from another folder");
		expect(first.projectId).toBe("shared-project");
		expect(await Effect.runPromise(repository.listProjectsFx)).toHaveLength(1);
	});
});
