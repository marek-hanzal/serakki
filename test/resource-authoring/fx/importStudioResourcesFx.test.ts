// @vitest-environment jsdom

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Deferred, Effect, Fiber } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createRemoteProjectRepositoryFx } from "~/project-authoring/fx/createRemoteProjectRepositoryFx";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { createStorageFn } from "~test/project-authoring/fx/createRemoteProjectRepositoryFx.test/storage";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";
import { createBrowserStudioResourceFilesFx } from "~/resource-authoring/fx/createBrowserStudioResourceFilesFx";
import { importStudioResourcesFx } from "~/resource-authoring/fx/importStudioResourcesFx";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

const project = {
	projectId: "project",
	title: "Studio test",
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 2,
	config: studioTestPayload.config,
	resources: studioTestResources,
};
const response = {
	type: "success",
	value: {
		project,
		resourceUids: [
			"item-water",
		],
	},
} as const;
const props = {
	projectId: "project",
	type: "artwork",
	files: [],
} as const;

afterEach(() => vi.unstubAllGlobals());

describe("resource import settlement", () => {
	it("rejects import before native dispatch during project replacement", async () => {
		const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
			createResourceFx: () => Effect.die("Unused Game resource."),
		});
		const admission = await rendererRuntime.runPromise(ProjectWriteAdmission);
		const release = Effect.runSync(
			admission.acquireReplacementFx("refresh-project", () => false),
		);
		const importResourcesFn = vi.fn(async () => response);
		vi.stubGlobal("serakki", {
			studio: {
				importResourcesFn,
			},
		});
		try {
			await expect(
				rendererRuntime.runPromise(importStudioResourcesFx(props)),
			).rejects.toMatchObject({
				operation: "upsert-resource",
			});
			expect(importResourcesFn).not.toHaveBeenCalled();
			expect(atomRegistry.get(StudioProjectAtom("project"))).toBeUndefined();
		} finally {
			Effect.runSync(release);
			await rendererRuntime.dispose();
			atomRegistry.dispose();
		}
	});

	it("publishes a dispatched native commit even when its caller is interrupted", async () => {
		let finishNative!: (value: typeof response) => void;
		const native = new Promise<typeof response>((resolve) => {
			finishNative = resolve;
		});
		let markStarted!: () => void;
		const started = new Promise<void>((resolve) => {
			markStarted = resolve;
		});
		vi.stubGlobal("serakki", {
			studio: {
				importResourcesFn: () => {
					markStarted();
					return native;
				},
			},
		});
		const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
			createResourceFx: () => Effect.die("Unused Game resource."),
		});
		const fiber = rendererRuntime.runFork(importStudioResourcesFx(props));
		try {
			await started;
			const interruption = Effect.runPromise(Fiber.interrupt(fiber));
			finishNative(response);
			await interruption;
			expect(atomRegistry.get(StudioProjectAtom("project"))).toEqual({
				...project,
				config: prepareGameConfigFn(project.config),
			});
		} finally {
			finishNative(response);
			await Effect.runPromise(Fiber.interrupt(fiber));
			await rendererRuntime.dispose();
			atomRegistry.dispose();
		}
	});

	it("publishes an accepted browser import after caller interruption during interruptible optimization", async () => {
		const admission = Effect.runSync(createProjectWriteAdmissionFx);
		const storage = createStorageFn();
		const repository = await Effect.runPromise(
			createRemoteProjectRepositoryFx(storage.fileSystem, () => Effect.void).pipe(
				Effect.provideService(ProjectWriteAdmission, admission),
			),
		);
		const initial = await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: studioTestPayload.config,
				resources: studioTestPayload.resources,
			}),
		);
		const sourceBytes = studioTestPayload.resources[0]?.bytes;
		if (sourceBytes === undefined) throw new Error("Missing source image fixture.");
		const started = Effect.runSync(Deferred.make<void>());
		const release = Effect.runSync(Deferred.make<void>());
		let processCalls = 0;
		const resourceFiles = Effect.runSync(createBrowserStudioResourceFilesFx(repository));
		const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
			createResourceFx: () => Effect.die("Unused Game resource."),
			studioResourceFiles: resourceFiles,
			studioProjectRepository: repository,
		});
		const file = new File(
			[
				Uint8Array.from(sourceBytes),
			],
			"accepted.avif",
			{
				type: "image/avif",
			},
		);
		Object.defineProperty(file, "arrayBuffer", {
			value: () => Promise.resolve(Uint8Array.from(sourceBytes).buffer),
		});
		const fiber = rendererRuntime.runFork(
			importStudioResourcesFx({
				projectId: initial.projectId,
				type: "artwork",
				files: [
					file,
				],
			}).pipe(
				Effect.provideService(ProjectWriteAdmission, admission),
				Effect.provideService(ImageProcessing, {
					bakeMaterialFx: () => Effect.die("Unexpected Material bake"),
					processFx: () =>
						Effect.gen(function* () {
							processCalls += 1;
							if (processCalls === 2) {
								yield* Deferred.succeed(started, undefined);
								yield* Deferred.await(release);
							}
							return {
								bytes: sourceBytes,
								width: 2,
								height: 2,
							};
						}).pipe(Effect.interruptible),
				}),
			),
		);
		try {
			await Effect.runPromise(Deferred.await(started));
			const accepted = await Effect.runPromise(repository.readProjectFx(initial.projectId));
			const imported = accepted?.resources.find(
				({ uid }) => !initial.resources.some((resource) => resource.uid === uid),
			);
			if (imported === undefined)
				throw new Error("Source was not accepted before optimization.");
			expect(
				repository
					.readResourcesFn()
					.find(({ identity }) => identity.resourceUid === imported.uid),
			).toMatchObject({
				source: {
					resource: {
						bytes: sourceBytes,
					},
				},
				pack: {
					resource: {
						bytes: sourceBytes,
					},
				},
			});
			expect(atomRegistry.get(StudioProjectAtom(initial.projectId))).toBeUndefined();
			const interruption = Effect.runPromise(Fiber.interrupt(fiber));
			await Promise.resolve();
			await Effect.runPromise(Deferred.succeed(release, undefined));
			await interruption;
			const committed = await Effect.runPromise(repository.readProjectFx(initial.projectId));
			expect(
				committed?.resources.find(({ uid }) => uid === imported.uid)?.pack?.version,
			).not.toBe(imported.pack?.version);
			expect(atomRegistry.get(StudioProjectAtom(initial.projectId))).toEqual(committed);
			await Effect.runPromise(repository.awaitIdleFx);
			expect(
				[
					...storage.files.entries(),
				]
					.filter(
						([path]) =>
							path.endsWith(`/artwork/${imported.uid}.avif`) ||
							path.endsWith(`/artwork/${imported.uid}.pack.avif`),
					)
					.map(([, file]) => file.bytes),
			).toEqual([
				sourceBytes,
				sourceBytes,
			]);
		} finally {
			await Effect.runPromise(Deferred.succeed(release, undefined));
			await Effect.runPromise(Fiber.interrupt(fiber));
			await rendererRuntime.dispose();
			atomRegistry.dispose();
			await Effect.runPromise(repository.closeFx);
		}
	});
});
