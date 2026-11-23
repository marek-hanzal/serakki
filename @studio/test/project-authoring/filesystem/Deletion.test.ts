// long-file: 279 lines; filesystem project repository deletion and invalid-project dismissal scenarios on one project test harness; each pins one catalog or removal failure ordering.
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Deferred, Effect, Exit, Fiber, FileSystem, PlatformError } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-fs-project-delete-");
});

afterEach(async () => harness.close());

describe("filesystem Studio project deletion", () => {
	it("dismisses the exact duplicate root without deleting either project's files", async () => {
		const seed = await harness.openRepository();
		const healthy = await harness.createProject(seed, "same-id");
		const healthyRoot = await Effect.runPromise(seed.readProjectRootFx(healthy.projectId));
		const duplicateRoot = await harness.createExternalProject("same-id");
		await harness.closeRepository(seed);
		const catalog = JSON.parse(await readFile(harness.catalogPath, "utf8"));
		catalog.projects.push({
			root: duplicateRoot,
			ownership: "external",
			createdAtMs: 1,
		});
		await writeFile(harness.catalogPath, JSON.stringify(catalog));
		const repository = await harness.openRepository();
		expect(await Effect.runPromise(repository.listProjectsFx)).toContainEqual(
			expect.objectContaining({
				type: "invalid",
				root: duplicateRoot,
			}),
		);
		for (const root of [
			healthyRoot!,
			"/unregistered",
		]) {
			await expect(
				Effect.runPromise(repository.dismissInvalidProjectFx(root)),
			).rejects.toThrow("not a currently blocked project");
		}
		await Effect.runPromise(repository.dismissInvalidProjectFx(duplicateRoot));
		await expect(access(join(duplicateRoot, "project.json"))).resolves.toBeUndefined();
		await expect(access(join(healthyRoot!, "project.json"))).resolves.toBeUndefined();
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([
			expect.objectContaining({
				type: "valid",
				project: expect.objectContaining({
					projectId: "same-id",
				}),
			}),
		]);
	});

	it("keeps a dismissed managed folder off Recent across discovery and allows explicit reopen after repair", async () => {
		const seed = await harness.openRepository();
		const project = await harness.createProject(seed);
		const root = await Effect.runPromise(seed.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Managed root missing.");
		const manifest = join(root, "project.json");
		const original = await readFile(manifest, "utf8");
		await harness.closeRepository(seed);
		await writeFile(manifest, "{broken");
		const repository = await harness.openRepository();
		await Effect.runPromise(repository.dismissInvalidProjectFx(root));
		// A separate catalog update also reconciles managed directories.
		await harness.createProject(repository, "another-project");
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.listProjectsFx)).toHaveLength(1);
		expect(await readFile(manifest, "utf8")).toBe("{broken");
		await writeFile(manifest, original);
		await Effect.runPromise(
			reopened.openProjectFx({
				root,
			}),
		);
		expect(await Effect.runPromise(reopened.listProjectsFx)).toContainEqual(
			expect.objectContaining({
				ownership: "managed",
				project: expect.objectContaining({
					projectId: project.projectId,
				}),
			}),
		);
	});
	it("removes the catalog entry when a loaded managed project was deleted outside Serakki", async () => {
		const repository = await harness.openRepository();
		const created = await harness.createProject(repository);
		const root = await Effect.runPromise(repository.readProjectRootFx(created.projectId));
		if (root === null) throw new Error("Managed project root missing.");
		await rm(root, {
			recursive: true,
		});

		await expect(
			Effect.runPromise(repository.deleteProjectFx(created.projectId)),
		).resolves.toBeUndefined();

		expect(await Effect.runPromise(repository.listProjectsFx)).toEqual([]);
		expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toBeNull();
		expect(JSON.parse(await readFile(harness.catalogPath, "utf8")).projects).toEqual([]);
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([]);
	});

	it("keeps a managed project registered when physical removal fails", async () => {
		const seeding = await harness.openRepository();
		const created = await harness.createProject(seeding);
		const root = await Effect.runPromise(seeding.readProjectRootFx(created.projectId));
		if (root === null) throw new Error("Managed project root missing.");
		await harness.closeRepository(seeding);

		const blockedRoot = join(harness.temporaryDirectory, "blocked-remove");
		await mkdir(blockedRoot);
		await writeFile(join(blockedRoot, "preserved"), "block removal");
		const nodeFileSystem = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const fileSystem: FileSystem.FileSystem = {
			...nodeFileSystem,
			remove: (target, options) =>
				String(target) === root
					? (rejection ??
						nodeFileSystem.remove(blockedRoot, {
							recursive: false,
						}))
					: nodeFileSystem.remove(target, options),
		};
		let rejection: Effect.Effect<never, PlatformError.PlatformError> | undefined;
		const repository = await harness.openRepository(fileSystem);

		await expect(
			Effect.runPromise(repository.deleteProjectFx(created.projectId)),
		).rejects.toThrow("could not be deleted");
		await expect(access(root)).resolves.toBeUndefined();
		expect(await Effect.runPromise(repository.listProjectsFx)).toEqual([
			expect.objectContaining({
				type: "valid",
				ownership: "managed",
				project: expect.objectContaining({
					projectId: created.projectId,
				}),
			}),
		]);

		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([
			expect.objectContaining({
				type: "valid",
				ownership: "managed",
				project: expect.objectContaining({
					projectId: created.projectId,
				}),
			}),
		]);
	});

	it("settles deletion after managed removal despite a catalog read failure", async () => {
		const seeding = await harness.openRepository();
		const created = await harness.createProject(seeding);
		const root = await Effect.runPromise(seeding.readProjectRootFx(created.projectId));
		if (root === null) throw new Error("Managed project root missing.");
		await harness.closeRepository(seeding);

		const nodeFileSystem = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const failure = PlatformError.systemError({
			_tag: "PermissionDenied",
			module: "FileSystem",
			method: "readFileString",
		});
		let failCatalogRead = false,
			rejectedReads = 0;
		const fileSystem: FileSystem.FileSystem = {
			...nodeFileSystem,
			remove: (target, options) =>
				nodeFileSystem.remove(target, options).pipe(
					String(target) === root
						? Effect.tap(() =>
								Effect.sync(() => {
									failCatalogRead = true;
								}),
							)
						: Effect.tap(() => Effect.void),
				),
			readFileString: (path, encoding) => {
				if (String(path) !== harness.catalogPath || !failCatalogRead)
					return nodeFileSystem.readFileString(path, encoding);
				failCatalogRead = false;
				rejectedReads += 1;
				return Effect.fail(failure);
			},
		};
		const repository = await harness.openRepository(fileSystem);

		await expect(
			Effect.runPromise(repository.deleteProjectFx(created.projectId)),
		).resolves.toBeUndefined();
		await expect(access(root)).rejects.toBeDefined();
		expect(rejectedReads).toBe(1);
		expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toBeNull();
		expect(await Effect.runPromise(repository.readProjectRootFx(created.projectId))).toBeNull();

		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([]);
	});

	it("joins accepted managed deletion before cancellation releases its owners", async () => {
		const native = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const removed = Effect.runSync(Deferred.make<void>()),
			finish = Effect.runSync(Deferred.make<void>());
		let target = "";
		const repository = await harness.openRepository({
			...native,
			remove: (path, options) =>
				native
					.remove(path, options)
					.pipe(
						Effect.andThen(
							String(path) === target
								? Deferred.succeed(removed, undefined).pipe(
										Effect.andThen(Deferred.await(finish)),
									)
								: Effect.void,
						),
					),
		});
		const created = await harness.createProject(repository);
		const root = await Effect.runPromise(repository.readProjectRootFx(created.projectId));
		if (root === null) throw new Error("Managed root missing.");
		target = root;
		const deleting = Effect.runFork(repository.deleteProjectFx(created.projectId));
		await Effect.runPromise(Deferred.await(removed));
		const cancelling = Effect.runFork(Fiber.interrupt(deleting));
		try {
			await Effect.runPromise(Effect.yieldNow);
			expect(cancelling.pollUnsafe()).toBeUndefined();
			expect(await Effect.runPromise(native.exists(root))).toBe(false);
			expect(
				await Effect.runPromise(
					native.exists(join(harness.projectsRoot, ".projects.lock")),
				),
			).toBe(true);
		} finally {
			Effect.runSync(Deferred.succeed(finish, undefined));
		}
		await Effect.runPromise(Fiber.join(cancelling));
		const exit = await Effect.runPromise(Fiber.await(deleting));
		if (Exit.isSuccess(exit)) throw new Error("Cancelled deletion reported success.");
		expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toBeNull();
		expect(await Effect.runPromise(repository.readProjectRootFx(created.projectId))).toBeNull();
		expect(JSON.parse(await readFile(harness.catalogPath, "utf8")).projects).toEqual([]);
		expect(
			await Effect.runPromise(native.exists(join(harness.projectsRoot, ".projects.lock"))),
		).toBe(false);
		await harness.closeRepository(repository);
		expect(await Effect.runPromise((await harness.openRepository()).listProjectsFx)).toEqual(
			[],
		);
	});
});
