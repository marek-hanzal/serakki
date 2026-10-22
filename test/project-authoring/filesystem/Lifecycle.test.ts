import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";

import { access, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, FileSystem, PlatformError } from "effect";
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
		const target = join(await realPath(root), "project.json");
		const before = await readFile(target, "utf8");
		const native = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const failure = PlatformError.systemError({
			_tag: "PermissionDenied",
			module: "FileSystem",
			method: "readFileString",
		});
		const defect = new Error("Open read cleanup failed.");
		let cause = Cause.fail(failure),
			rejectRead = true;
		const repository = await harness.openRepository({
			...native,
			readFileString: (path, encoding) =>
				String(path) === target && rejectRead
					? Effect.failCause(cause)
					: native.readFileString(path, encoding),
		});
		const catalogBefore = await readFile(harness.catalogPath, "utf8");
		const openFx = repository.openProjectFx({
			root,
		});
		const rejected = await Effect.runPromise(openFx.pipe(Effect.flip));
		expect(rejected.operation).toBe("import-json-directory");
		expect(rejected.cause).toBe(failure);
		cause = Cause.combine(Cause.combine(cause, Cause.die(defect)), Cause.interrupt(641));
		const exit = await Effect.runPromiseExit(openFx);
		if (Exit.isSuccess(exit)) throw new Error("Mixed Open read was accepted.");
		expect(exit.cause.reasons).toHaveLength(1);
		const fatal = exit.cause.reasons[0];
		if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
			throw new Error("Open read Cause was flattened.");
		expect(fatal.defect.reasons).toMatchObject(
			cause.reasons.map(({ annotations: _, ...reason }) => reason),
		);
		expect(fatal.defect.reasons.find(Cause.isFailReason)?.error).toBe(failure);
		expect(fatal.defect.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		expect(
			await Effect.runPromise(repository.readProjectFx(studioTestPayload.config.meta.id)),
		).toBeNull();
		expect(await readFile(target, "utf8")).toBe(before);
		expect(await readFile(harness.catalogPath, "utf8")).toBe(catalogBefore);
		expect(
			await Effect.runPromise(native.exists(join(await realPath(root), "studio.lock"))),
		).toBe(false);
		rejectRead = false;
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
		const target = join(await realPath(root), "project.json");
		const native = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const failure = PlatformError.systemError({
			_tag: "PermissionDenied",
			module: "FileSystem",
			method: "readFileString",
		});
		const defect = new Error("Refresh read cleanup failed.");
		let cause = Cause.fail(failure),
			rejectRead = false;
		const repository = await harness.openRepository({
			...native,
			readFileString: (path, encoding) =>
				String(path) === target && rejectRead
					? Effect.failCause(cause)
					: native.readFileString(path, encoding),
		});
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
		const before = await readFile(gamePath, "utf8");
		const catalogBefore = await readFile(harness.catalogPath, "utf8");
		rejectRead = true;
		const failed = await Effect.runPromise(
			repository.refreshProjectFx(opened.projectId).pipe(Effect.flip),
		);
		expect(failed.operation).toBe("refresh-project");
		expect(failed.cause).toBe(failure);
		cause = Cause.combine(Cause.combine(cause, Cause.die(defect)), Cause.interrupt(642));
		const exit = await Effect.runPromiseExit(repository.refreshProjectFx(opened.projectId));
		if (Exit.isSuccess(exit)) throw new Error("Mixed Refresh read was accepted.");
		expect(exit.cause.reasons).toHaveLength(1);
		const fatal = exit.cause.reasons[0];
		if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
			throw new Error("Refresh read Cause was flattened.");
		expect(fatal.defect.reasons).toMatchObject(
			cause.reasons.map(({ annotations: _, ...reason }) => reason),
		);
		expect(fatal.defect.reasons.find(Cause.isFailReason)?.error).toBe(failure);
		expect(fatal.defect.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		expect(await Effect.runPromise(repository.readProjectFx(opened.projectId))).toEqual(opened);
		expect(await Effect.runPromise(repository.readProjectFx("renamed-project"))).toBeNull();
		expect(await Effect.runPromise(repository.readProjectRootFx(opened.projectId))).toBe(
			await realPath(root),
		);
		expect(await readFile(gamePath, "utf8")).toBe(before);
		expect(await readFile(harness.catalogPath, "utf8")).toBe(catalogBefore);
		expect(
			await Effect.runPromise(native.exists(join(await realPath(root), "studio.lock"))),
		).toBe(false);
		rejectRead = false;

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
