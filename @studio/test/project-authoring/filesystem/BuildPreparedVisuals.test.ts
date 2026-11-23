// long-file: 256 lines; filesystem prepared-visual scenarios share one harness and assert native staging, Build copies and Optimize against the same on-disk pack.
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";
import { Deferred, Effect, FileSystem } from "effect";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { expect, it } from "vitest";
import { createProjectTestHarness } from "./support/createProjectTestHarness";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { serveResourceFx } from "~/resource-delivery/fx/serveResourceFx";

it("filesystem Studio copies prepared visuals without reusing a stale Build projection", async () => {
	const harness = await createProjectTestHarness("serakki-studio-prepared-visual-");
	const publishPack = Effect.runSync(Deferred.make<void>());
	try {
		const root = await harness.createExternalProject("studio-prepared-visual");
		const prepared = join(root, "artwork", "402.pack.avif");
		// A same-size hand-placed pack is not recognized as optimized, so Optimize repairs it.
		const preparedBytes = Buffer.from(await readFile(join(root, "artwork", "402.avif")));
		preparedBytes[preparedBytes.length - 1]! ^= 1;
		await writeFile(prepared, preparedBytes);
		const nativeFiles = Effect.runSync(
			FileSystem.FileSystem.pipe(Effect.provide(TestNodeServicesLayer)),
		);
		const repository = await harness.openRepository({
			...nativeFiles,
			rename: (source, target) =>
				(target === prepared ? Deferred.await(publishPack) : Effect.void).pipe(
					Effect.andThen(nativeFiles.rename(source, target)),
				),
		});
		const project = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);
		const packLocation = await Effect.runPromise(
			repository.readResourceLocationFx({
				projectId: project.projectId,
				resourceUid: U.waterArtwork,
				body: "pack",
			}),
		);
		expect(packLocation?.version).toBe(
			project.resources.find(({ uid }) => uid === U.waterArtwork)?.pack?.version,
		);
		if (packLocation === null) throw new Error("Prepared preview has no native location.");
		expect(await readFile(packLocation.path)).toEqual(preparedBytes);
		const initial = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		expect(await readFile(join(root, "build", "402.avif"))).toEqual(preparedBytes);
		const preparedAt = (await stat(prepared)).mtime;
		await rm(join(root, "build"), {
			recursive: true,
		});
		const commit = await Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: serializeGameConfigFn({
					...project.config,
					meta: {
						...project.config.meta,
						title: "Fresh Studio config",
					},
				}),
			}),
		);
		const current = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		expect(await readFile(prepared)).toEqual(preparedBytes);
		expect((await stat(prepared)).mtime).toEqual(preparedAt);
		expect(await readFile(join(root, "build", "402.avif"))).toEqual(preparedBytes);
		expect(current.revision).toBe(commit.revision);
		expect(current.contentHash).not.toBe(initial.contentHash);
		const directory = await Effect.runPromise(
			readGameDirectoryFx({
				input: join(root, "build"),
			}).pipe(Effect.provide(TestNodeServicesLayer)),
		);
		expect(directory.projectRevision).toBe(commit.revision);
		expect(directory.config.meta.title).toBe("Fresh Studio config");
		const resource = project.resources.find(({ uid }) => uid === U.waterArtwork);
		const optimizeFx = repository.optimizeResourceFx;
		if (resource === undefined || optimizeFx === undefined)
			throw new Error("Native optimization unavailable.");
		const optimized = await Effect.runPromise(
			optimizeFx({
				projectId: project.projectId,
				resourceUid: resource.uid,
				expectedVersion: resource.version,
			}),
		);
		const preview = await Effect.runPromise(
			repository.readResourceLocationFx({
				projectId: project.projectId,
				resourceUid: resource.uid,
				body: "pack",
			}),
		);
		if (preview === null) throw new Error("Accepted optimized preview missing.");
		expect(preview.version).toBe(
			optimized.resources.find(({ uid }) => uid === resource.uid)?.pack?.version,
		);
		expect(preview.path).not.toBe(prepared);
		const response = await Effect.runPromise(
			serveResourceFx(new Request("http://localhost/api/media/studio"), preview),
		);
		expect(response.status).toBe(200);
		expect(Buffer.from(await response.arrayBuffer())).toEqual(
			await readFile(join(root, "artwork", "402.avif")),
		);
		// Persistence is deliberately blocked: the preview must already show accepted bytes.
		expect(await readFile(prepared)).toEqual(preparedBytes);
	} finally {
		Effect.runSync(Deferred.succeed(publishPack, undefined));
		await harness.close();
	}
});

it("keeps a pack whose size differs from its source as already optimized", async () => {
	const harness = await createProjectTestHarness("serakki-studio-optimized-visual-");
	try {
		const root = await harness.createExternalProject("studio-optimized-visual");
		const pack = join(root, "artwork", "402.pack.avif");
		const packBytes = Buffer.from("optimized artwork");
		await writeFile(pack, packBytes);
		const repository = await harness.openRepository();
		const project = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);
		const resource = project.resources.find(({ uid }) => uid === U.waterArtwork);
		const optimizeFx = repository.optimizeResourceFx;
		if (resource === undefined || optimizeFx === undefined)
			throw new Error("Native optimization unavailable.");
		const optimized = await Effect.runPromise(
			optimizeFx({
				projectId: project.projectId,
				resourceUid: resource.uid,
				expectedVersion: resource.version,
			}),
		);
		expect(optimized.revision).toBe(project.revision);
		expect(optimized.resources.find(({ uid }) => uid === resource.uid)?.pack).toEqual(
			resource.pack,
		);
		await Effect.runPromise(repository.awaitProjectIdleFx(project.projectId));
		expect(await readFile(pack)).toEqual(packBytes);
	} finally {
		await harness.close();
	}
});

it("serves a newly saved Material bake from native staging while autosave is blocked", async () => {
	const harness = await createProjectTestHarness("serakki-studio-baked-material-");
	const publish = Effect.runSync(Deferred.make<void>()),
		writing = Effect.runSync(Deferred.make<void>()),
		selected = Effect.runSync(Deferred.make<void>());
	let bloomPath: string | undefined;
	try {
		const root = await realpath(await harness.createExternalProject("studio-baked-material"));
		const nativeFiles = Effect.runSync(
			FileSystem.FileSystem.pipe(Effect.provide(TestNodeServicesLayer)),
		);
		const repository = await harness.openRepository({
			...nativeFiles,
			rename: (source, target) =>
				(dirname(target) === join(root, "material") && target.endsWith(".bin")
					? Deferred.await(selected).pipe(
							Effect.andThen(() =>
								target === bloomPath
									? Deferred.succeed(writing, undefined).pipe(
											Effect.andThen(Deferred.await(publish)),
										)
									: Effect.void,
							),
						)
					: Effect.void
				).pipe(Effect.andThen(nativeFiles.rename(source, target))),
		});
		const project = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);
		const config = {
			...serializeGameConfigFn(project.config),
			materials: project.config.materials.map((value) => ({
				...value,
				emissive: {
					color: "#FFD080",
					intensity: 2,
					bloom: {
						radius: 0.2,
						intensity: 1,
					},
				},
			})),
		};
		const saved = await Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config,
			}),
		);
		const uid = readMaterialBakeResourceUidFn(saved.config.materials[0]!, "bloom");
		if (uid === undefined) throw new Error("Saved Material has no bloom binding");
		const onDisk = join(root, "material", `${uid}.bin`);
		const before = await readFile(onDisk).catch(() => undefined);
		bloomPath = onDisk;
		Effect.runSync(Deferred.succeed(selected, undefined));
		await Effect.runPromise(Deferred.await(writing));
		expect(
			(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision,
		).toBe(saved.revision);
		const location = await Effect.runPromise(
			repository.readResourceLocationFx({
				projectId: project.projectId,
				resourceUid: uid,
			}),
		);
		if (!location) throw Error("Accepted Material is unavailable");
		expect(location.path).not.toBe(onDisk);
		expect(location.version).toBe(
			(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.resources.find(
				(resource) => resource.uid === uid,
			)?.version,
		);
		const response = await Effect.runPromise(
			serveResourceFx(new Request("http://localhost/api/media/studio"), location),
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe("application/octet-stream");
		const bytes = new Uint8Array(await response.arrayBuffer());
		expect(bytes.byteLength).toBeGreaterThan(0);
		expect(await readFile(onDisk).catch(() => undefined)).toEqual(before);
		Effect.runSync(Deferred.succeed(publish, undefined));
		await Effect.runPromise(repository.awaitIdleFx);
		expect(await readFile(onDisk)).toEqual(Buffer.from(bytes));
	} finally {
		Effect.runSync(Deferred.succeed(selected, undefined));
		Effect.runSync(Deferred.succeed(publish, undefined));
		await harness.close();
	}
});
