// long-file: 406 lines; filesystem project write scenarios: root rekey, external Item edits, Image byte replacement and Music staging drain share one native project harness.
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { access, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { Cause, Deferred, Effect, Exit, Fiber, FileSystem, PlatformError } from "effect";
import { createTestImage } from "~test/image-processing/testImage";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-fs-writes-");
});

afterEach(async () => harness.close());

describe("filesystem Studio project writes", () => {
	it("rekeys the native root and reopens the exact renamed Project identity", async () => {
		const repository = await harness.openRepository();
		const created = await harness.createProject(repository);
		const root = await Effect.runPromise(repository.readProjectRootFx(created.projectId));
		if (root === null) throw new Error("Managed project root missing.");
		const renamed = await Effect.runPromise(
			repository.replaceConfigFx({
				projectId: created.projectId,
				expectedRevision: created.revision,
				config: serializeGameConfigFn({
					...created.config,
					meta: {
						...created.config.meta,
						id: "project-renamed",
					},
				}),
			}),
		);

		expect(renamed).toMatchObject({
			projectId: "project-renamed",
		});
		expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toBeNull();
		expect(await Effect.runPromise(repository.readProjectRootFx(created.projectId))).toBeNull();
		expect(await Effect.runPromise(repository.readProjectRootFx("project-renamed"))).toBe(root);

		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.readProjectFx("project-renamed"))).toMatchObject({
			projectId: "project-renamed",
		});
		expect(await Effect.runPromise(reopened.readProjectRootFx("project-renamed"))).toBe(root);
	});
	it("retains an external Item edit through source loss without unchanged media I/O or JSON readback", async () => {
		const seedingRepository = await harness.openRepository();
		const externalRoot = await harness.createExternalProject();
		const created = await Effect.runPromise(
			seedingRepository.openProjectFx({
				root: externalRoot,
			}),
		);
		const root = await Effect.runPromise(
			seedingRepository.readProjectRootFx(created.projectId),
		);
		if (root === null) throw new Error("External project root missing.");
		await harness.closeRepository(seedingRepository);

		const nodeFileSystem = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const publishedTargets = new Set<string>();
		const mediaOperations: string[] = [];
		const jsonReads = new Set<string>();
		const recordReadFn = (target: string) => {
			if (target.endsWith(".avif")) mediaOperations.push(target);
			if (target.startsWith(`${root}${sep}`) && target.endsWith(".json"))
				jsonReads.add(target);
		};
		const fileSystem: FileSystem.FileSystem = {
			...nodeFileSystem,
			readFile: (target) => {
				recordReadFn(target);
				return nodeFileSystem.readFile(target);
			},
			readFileString: (target, encoding) => {
				recordReadFn(target);
				return nodeFileSystem.readFileString(target, encoding);
			},
			stat: (target) => {
				if (target.endsWith(".avif")) mediaOperations.push(target);
				return nodeFileSystem.stat(target);
			},
			writeFile: (target, bytes, options) => {
				publishedTargets.add(String(target));
				return nodeFileSystem.writeFile(target, bytes, options);
			},
		};
		const repository = await harness.openRepository(fileSystem);
		const statusFx = repository.readPersistenceStatusFx;
		if (statusFx === undefined) throw new Error("Missing persistence status.");
		publishedTargets.clear();
		mediaOperations.length = 0;
		jsonReads.clear();
		const water = requireConfigItem(created.config, U.water);
		await Effect.runPromise(
			repository.upsertItemFx({
				projectId: created.projectId,
				expectedRevision: created.revision,
				item: {
					...water,
					title: "Fresh Water",
					artwork: {
						...water.artwork,
						scale: 0.65,
					},
				},
			}),
		);

		expect([
			...publishedTargets,
		]).toEqual([]);
		const registered = await readFile(harness.catalogPath, "utf8");
		const offline = `${root}.offline`;
		await rename(root, offline);
		await expect(Effect.runPromise(repository.awaitIdleFx)).rejects.toMatchObject({
			operation: "await-idle",
		});
		await expect(access(root)).rejects.toMatchObject({
			code: "ENOENT",
		});
		expect(await Effect.runPromise(statusFx(created.projectId))).toMatchObject({
			pending: true,
			error: expect.any(String),
		});
		const accepted = await Effect.runPromise(repository.readProjectFx(created.projectId));
		if (accepted === null) throw new Error("Accepted project disappeared with its folder.");
		const latest = await Effect.runPromise(
			repository.upsertItemFx({
				projectId: accepted.projectId,
				expectedRevision: accepted.revision,
				item: {
					...requireConfigItem(accepted.config, U.water),
					title: "Newest Water",
				},
			}),
		);
		await mkdir(root);
		await expect(Effect.runPromise(repository.awaitIdleFx)).rejects.toMatchObject({
			operation: "await-idle",
		});
		await expect(access(join(root, "project.json"))).rejects.toMatchObject({
			code: "ENOENT",
		});
		expect([
			...publishedTargets,
		]).toEqual([]);
		expect(await readFile(harness.catalogPath, "utf8")).toBe(registered);
		await rm(root, {
			recursive: true,
		});
		await rename(offline, root);
		await Effect.runPromise(repository.awaitIdleFx);
		expect(await Effect.runPromise(statusFx(created.projectId))).toEqual({
			pending: false,
		});
		expect([
			...publishedTargets,
		]).toEqual([
			join(root, "project.json.pending"),
		]);
		expect(mediaOperations).toEqual([]);
		expect(
			[
				...jsonReads,
			].sort(),
		).toEqual([]);
		const savedItem = JSON.parse(
			await Effect.runPromise(nodeFileSystem.readFileString(join(root, "project.json"))),
		);
		expect(savedItem.config.items[U.water].artwork.scale).toBe(0.65);
		expect(savedItem.config.items[U.water].title).toBe("Newest Water");
		expect(savedItem.revision).toBe(latest.revision);
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		const project = await Effect.runPromise(reopened.readProjectFx(created.projectId));
		expect(project?.config.itemById.get(U.water)?.artwork.scale).toBe(0.65);
		expect(project?.config.itemById.get(U.water)?.title).toBe("Newest Water");
	});
	it("replaces rectangular Image bytes under the same Hero role and removes the obsolete file after reassignment", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Managed project root missing.");
		const source = join(harness.temporaryDirectory, "wide-image.avif");
		await writeFile(
			source,
			await createTestImage({
				width: 3,
				height: 2,
				format: "avif",
				color: [
					120,
					80,
					200,
					255,
				],
			}),
		);
		const bytes = await readFile(source);
		const replaced = await Effect.runPromise(
			repository.replaceResourceFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUid: U.hero,
				resource: {
					uid: U.hero,
					type: "image",
					title: "Wide hero",
					path: source,
					size: bytes.byteLength,
				},
			}),
		);
		expect(replaced.config.resources.hero).toBe(U.hero);
		expect(replaced.resources.find(({ uid }) => uid === U.hero)).toMatchObject({
			title: "Wide hero",
			size: bytes.byteLength,
			type: "image",
		});
		await Effect.runPromise(repository.awaitIdleFx);
		expect(await readFile(join(root, "image", "401.avif"))).toEqual(bytes);
		expect(await readFile(join(root, "image", "401.pack.avif"))).toEqual(bytes);
		expect(
			JSON.parse(await readFile(join(root, "project.json"), "utf8")).resources,
		).toContainEqual({
			uid: U.hero,
			type: "image",
			title: "Wide hero",
		});
		const backup = await Effect.runPromise(
			repository.upsertResourceFilesFx({
				projectId: project.projectId,
				resources: [
					{
						uid: 7001,
						type: "image",
						title: "Backup",
						path: source,
						size: bytes.byteLength,
					},
				],
			}),
		);
		const reassigned = await Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: backup.revision,
				config: serializeGameConfigFn({
					...backup.config,
					resources: {
						...backup.config.resources,
						hero: 7001,
					},
				}),
			}),
		);
		const deleted = await Effect.runPromise(
			repository.deleteResourcesFx({
				projectId: project.projectId,
				expectedRevision: reassigned.revision,
				resourceUids: [
					U.hero,
				],
			}),
		);
		expect(deleted.config.resources.hero).toBe(7001);
		expect(deleted.resources.some(({ uid }) => uid === U.hero)).toBe(false);
		await Effect.runPromise(repository.awaitIdleFx);
		await expect(readFile(join(root, "image", "401.avif"))).rejects.toMatchObject({
			code: "ENOENT",
		});
		await expect(readFile(join(root, "image", "401.pack.avif"))).rejects.toMatchObject({
			code: "ENOENT",
		});
	});

	it("drains staged Music before retirement and retains cleanup failure across cancelled Close", async () => {
		const native = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const entered = Effect.runSync(Deferred.make<void>());
		const release = Effect.runSync(Deferred.make<void>());
		let stagingRoot = "",
			rejectCleanup = true;
		const denied = PlatformError.systemError({
			_tag: "PermissionDenied",
			module: "FileSystem",
			method: "remove",
		});
		const defect = new Error("Temporary import cleanup failed.");
		const cleanupCause = Cause.combine(
			Cause.combine(Cause.fail(denied), Cause.die(defect)),
			Cause.interrupt(741),
		);
		const repository = await harness.openRepository({
			...native,
			makeTempDirectory: (options) =>
				native.makeTempDirectory(options).pipe(
					Effect.tap((root) =>
						Effect.sync(() => {
							if (stagingRoot === "") stagingRoot = root;
						}),
					),
				),
			remove: (target, options) =>
				Effect.suspend(() =>
					target === stagingRoot && rejectCleanup
						? Deferred.succeed(entered, undefined).pipe(
								Effect.andThen(Deferred.await(release)),
								Effect.andThen(Effect.failCause(cleanupCause)),
							)
						: native.remove(target, options),
				),
		});
		const project = await harness.createProject(repository);
		const source = join(harness.temporaryDirectory, "7002.ogg");
		const bytes = createTestOggOpusBytesFn();
		await writeFile(source, bytes);

		const committed = await Effect.runPromise(
			repository.upsertResourceFilesFx({
				projectId: project.projectId,
				resources: [
					{
						uid: 7002,
						path: source,
						size: bytes.byteLength,
						title: "Test audio",
						type: "music",
					},
				],
			}),
		);
		await rm(source);
		const location = await Effect.runPromise(
			repository.readResourceLocationFx({
				projectId: project.projectId,
				resourceUid: 7002,
			}),
		);
		if (location === null) throw new Error("Accepted media has no native location.");
		expect(await readFile(location.path)).toEqual(bytes);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Managed project root missing.");
		const closing = Effect.runFork(repository.closeFx);
		await Effect.runPromise(Deferred.await(entered));
		const cancelling = Effect.runFork(Fiber.interrupt(closing));
		try {
			await Effect.runPromise(Effect.yieldNow);
			expect(closing.pollUnsafe()).toBeUndefined();
			expect(cancelling.pollUnsafe()).toBeUndefined();
			expect(await readFile(location.path)).toEqual(bytes);
			expect(await readFile(join(root, "music", "7002.ogg"))).toEqual(bytes);
			expect(JSON.parse(await readFile(join(root, "project.json"), "utf8")).revision).toBe(
				committed.revision,
			);
		} finally {
			Effect.runSync(Deferred.succeed(release, undefined));
		}
		await Effect.runPromise(Fiber.join(cancelling));
		const exit = await Effect.runPromise(Fiber.await(closing));
		if (Exit.isSuccess(exit))
			throw new Error("Temporary import cleanup failure was swallowed.");
		const fatal = exit.cause.reasons.find(Cause.isDieReason);
		if (fatal === undefined || !Cause.isCause(fatal.defect))
			throw new Error("Temporary import cleanup Cause was flattened.");
		expect(fatal.defect.reasons).toMatchObject(
			cleanupCause.reasons.map(({ annotations: _, ...reason }) => reason),
		);
		expect(fatal.defect.reasons.find(Cause.isFailReason)?.error).toBe(denied);
		expect(fatal.defect.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		rejectCleanup = false;
		await harness.closeRepository(repository);
		expect(await Effect.runPromise(native.exists(stagingRoot))).toBe(false);

		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.readProjectFx(project.projectId))).toMatchObject({
			resources: expect.arrayContaining([
				expect.objectContaining({
					uid: 7002,
					size: bytes.byteLength,
					title: "Test audio",
					type: "music",
				}),
			]),
			revision: committed.revision,
		});
	});
});
