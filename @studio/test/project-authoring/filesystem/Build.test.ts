// long-file: 321 lines; filesystem project build scenarios: resource ordering, portable publication, external artifact rejection, diagnostics provenance and snapshot isolation share one native project harness.
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { Cause, Effect, Exit, FileSystem, PlatformError } from "effect";
import { access, readFile, readdir, realpath, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	createTestAvifBytes,
	createAlternateTestAvifBytes,
} from "~test/game-directory-support/fn/createTestAvifBytes";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";

let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-fs-project-build-");
});

afterEach(async () => harness.close());

describe("filesystem Studio project build", () => {
	it("builds after replacing an early-sorting resource and adding earlier Artwork without Refresh", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const alternateHero = createAlternateTestAvifBytes();
		const alternateHeroPath = join(harness.temporaryDirectory, "alternate-401.avif");
		const artwork = createTestAvifBytes();
		const artworkPath = join(harness.temporaryDirectory, "aa.avif");
		await Promise.all([
			writeFile(alternateHeroPath, alternateHero),
			writeFile(artworkPath, artwork),
		]);
		await Effect.runPromise(
			repository.replaceResourceFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUid: U.hero,
				resource: {
					uid: U.hero,
					type: "image",
					title: "hero",
					path: alternateHeroPath,
					size: alternateHero.byteLength,
				},
			}),
		);
		const updated = await Effect.runPromise(
			repository.upsertResourceFilesFx({
				projectId: project.projectId,
				resources: [
					{
						uid: 11,
						type: "artwork",
						title: "aa",
						path: artworkPath,
						size: artwork.byteLength,
					},
				],
			}),
		);
		await expect(
			Effect.runPromise(
				repository.buildProjectFx({
					projectId: project.projectId,
				}),
			),
		).resolves.toMatchObject({
			revision: updated.revision,
			version: "1.0",
		});
		expect(updated.resources.map(({ uid }) => uid)).toEqual([
			11,
			U.hero,
			U.waterArtwork,
		]);
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(
			(await Effect.runPromise(reopened.readProjectFx(project.projectId)))?.resources,
		).toMatchObject(
			updated.resources.map(({ version: _version, pack, ...resource }) => ({
				...resource,
				...(pack === undefined
					? {}
					: {
							pack: {
								size: pack.size,
							},
						}),
			})),
		);
	});

	it("publishes a verified portable directory with the requested artifact hash", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository, "project.build");
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Project root is missing.");
		const artifact = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		const contentHash = artifact.contentHash;
		if (contentHash === undefined) throw new Error("Native Build has no content hash.");

		expect(artifact).toMatchObject({
			projectId: "project.build",
			revision: project.revision,
		});
		expect((await readdir(join(root, "build"))).sort()).toEqual([
			"401.avif",
			"402.avif",
			"pack.json",
		]);
		const content = await Effect.runPromise(
			repository.withProjectBuildPathFx(
				{
					projectId: project.projectId,
					expectedRevision: artifact.revision,
					contentHash,
				},
				(path) =>
					readGameDirectoryFx({
						input: path,
					}).pipe(Effect.provide(TestNodeServicesLayer)),
			),
		);
		expect(content.contentHash).toBe(artifact.contentHash);
		const { resources, ...pack } = GamePackSchema.parse(
			JSON.parse(await readFile(join(root, "build", "pack.json"), "utf8")),
		);
		const sourceVersions = new Map(
			project.resources.map(({ uid, version, pack }) => [
				uid,
				pack?.version ?? version,
			]),
		);
		expect(artifact.pack).toEqual(pack);
		expect(artifact.resources).toEqual(
			resources.map(({ uid, type, title, size, version }) => ({
				uid,
				type,
				title,
				size,
				version: sourceVersions.get(uid),
				hash: version,
			})),
		);
	});

	it("rejects unavailable or changed external artifacts without recreating the root or editing gitignore", async () => {
		const root = await realpath(await harness.createExternalProject("project-tamper"));
		await writeFile(join(root, ".gitignore"), "custom-output/\n");
		const native = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(TestNodeServicesLayer)),
		);
		const failure = PlatformError.systemError({
			_tag: "PermissionDenied",
			module: "FileSystem",
			method: "access",
		});
		const defect = new Error("Artifact access failed with a defect.");
		const cause = Cause.combine(
			Cause.combine(Cause.fail(failure), Cause.die(defect)),
			Cause.interrupt(771),
		);
		let rejectAccess = false;
		const repository = await harness.openRepository({
			...native,
			access: (target, options) =>
				target === root && rejectAccess
					? Effect.failCause(cause)
					: native.access(target, options),
		});
		const project = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);
		const artifact = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		const contentHash = artifact.contentHash;
		if (contentHash === undefined) throw new Error("Native Build has no content hash.");
		const source = await readFile(join(root, "project.json"));
		const registered = await readFile(harness.catalogPath);
		const statusFx = repository.readPersistenceStatusFx;
		if (statusFx === undefined) throw new Error("Missing persistence status.");
		expect(await Effect.runPromise(statusFx(project.projectId))).toEqual({
			pending: false,
		});
		let consumed = 0;
		const readFx = repository.withProjectBuildPathFx(
			{
				projectId: project.projectId,
				expectedRevision: artifact.revision,
				contentHash,
			},
			() =>
				Effect.sync(() => {
					consumed += 1;
				}),
		);
		const offline = `${root}.offline`;
		await rename(root, offline);
		await expect(Effect.runPromise(readFx)).rejects.toMatchObject({
			operation: "read-project-build",
		});
		expect(consumed).toBe(0);
		await expect(access(root)).rejects.toMatchObject({
			code: "ENOENT",
		});
		expect(await readFile(harness.catalogPath)).toEqual(registered);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
		await rename(offline, root);
		await Effect.runPromise(readFx);
		expect(consumed).toBe(1);
		expect(await readFile(join(root, "project.json"))).toEqual(source);
		rejectAccess = true;
		const failed = await Effect.runPromiseExit(readFx);
		rejectAccess = false;
		if (Exit.isSuccess(failed)) throw new Error("Mixed artifact access succeeded.");
		const fatal = failed.cause.reasons.find(Cause.isDieReason);
		if (fatal === undefined || !Cause.isCause(fatal.defect))
			throw new Error("Artifact access Cause was flattened.");
		expect(fatal.defect.reasons).toMatchObject(
			cause.reasons.map(({ annotations: _, ...reason }) => reason),
		);
		expect(fatal.defect.reasons.find(Cause.isFailReason)?.error).toBe(failure);
		expect(fatal.defect.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		expect(consumed).toBe(1);
		await writeFile(join(root, "build", "401.avif"), "changed image bytes");

		await expect(
			Effect.runPromise(
				repository.withProjectBuildPathFx(
					{
						projectId: project.projectId,
						expectedRevision: artifact.revision,
						contentHash,
					},
					() => Effect.void,
				),
			),
		).rejects.toMatchObject({
			operation: "read-project-build",
			cause: expect.objectContaining({
				message: "Built resource 401 differs from its pack.",
			}),
		});
		expect(await readFile(join(root, ".gitignore"), "utf8")).toBe("custom-output/\n");
	});

	it("preserves blocking diagnostics with project-relative provenance", async () => {
		const root = await harness.createExternalProject("project-invalid-resource");
		await unlink(join(root, "artwork", "402.avif"));
		const target = join(root, "project.json");
		const snapshot = JSON.parse(await readFile(target, "utf8"));
		snapshot.resources = snapshot.resources.filter(
			(resource: { uid: number }) => resource.uid !== U.waterArtwork,
		);
		await writeFile(target, JSON.stringify(snapshot));
		const repository = await harness.openRepository();
		const project = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);

		await expect(
			Effect.runPromise(
				repository.buildProjectFx({
					projectId: project.projectId,
				}),
			),
		).rejects.toMatchObject({
			operation: "build-project",
			diagnostics: [
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.ResourceMissing,
					source: "project.json",
				}),
			],
		});
	});

	it("builds the accepted memory snapshot while external source changes wait for explicit Refresh", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository, "project.external-change");
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Missing root.");
		const target = join(root, "project.json");
		await writeFile(target, "{ externally broken JSON");
		const artifact = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		const payload = await Effect.runPromise(
			readGameDirectoryFx({
				input: join(root, "build"),
			}).pipe(Effect.provide(TestNodeServicesLayer)),
		);
		expect(payload.config.meta.title).toBe(project.config.meta.title);
		expect(artifact.revision).toBe(project.revision);
		expect(JSON.parse(await readFile(target, "utf8")).config.meta.title).toBe(project.config.meta.title);
	});
});
