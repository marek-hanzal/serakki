import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, Layer } from "effect";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";
import { DefaultAtmosphereLighting } from "~studio/atmosphere-authoring/constant/DefaultAtmosphereLighting";
import { createNativeEngineImageLayer } from "~/engine-worker/layer/createNativeEngineImageLayer";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createFilesystemStudioProjectRepositoryFx } from "~studio/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";

vi.mock("~studio/image-processing/worker/NodeImageWorkerUrl", () => ({
	NodeImageWorkerUrl: new URL("../../../.out/build/imageProcessing.worker.mjs", import.meta.url),
}));

export const U = {
	hero: 1,
	waterArtwork: 2,
	home: 3,
	atmosphere: 4,
	material: 5,
	water: 6,
};

const createCliTestConfig = () =>
	GameConfigSchema.parse({
		groups: [],
		counters: [],
		cursors: {},
		meta: {
			id: "cli-fixture",
			title: "CLI fixture",
			defaultSpaceSize: {
				width: 1,
				height: 1,
			},
		},
		resources: {
			hero: U.hero,
		},
		music: {
			playlists: {},
		},
		sfx: {
			events: {},
		},
		materials: [
			{
				uid: U.material,
				title: "Water",
				artworkUid: U.waterArtwork,
			},
		],
		atmospheres: [
			{
				uid: U.atmosphere,
				title: "Default",
				lighting: {
					...structuredClone(DefaultAtmosphereLighting),
					phases: DefaultAtmosphereLighting.phases.map((phase, index) => ({
						...structuredClone(phase),
						uid: 100 + index,
					})),
				},
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		spaces: [
			{
				uid: U.home,
				title: "Room",
				atmosphereUid: U.atmosphere,
				width: 1,
				height: 1,
				board: [],
			},
		],
		items: {
			[U.water]: {
				uid: U.water,
				title: "Water",
				ui: "detail",
				trigger: "open",
				artwork: {
					materialUid: U.material,
					scale: 1,
				},
			},
		},
	});

const avif = Buffer.from(
	"AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAAYRtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAADRpbG9jAAAAAERAAAIAAQAAAAABqAABAAAAAAAAACAAAgAAAAAByAABAAAAAAAAABIAAAA4aWluZgAAAAAAAgAAABVpbmZlAgAAAAABAABhdjAxAAAAABVpbmZlAgAAAAACAABhdjAxAAAAAA5waXRtAAAAAAABAAAAw2lwcnAAAACdaXBjbwAAAAxhdjFDgSACAAAAABNjb2xybmNseAABAA0AAIAAAAAUaXNwZQAAAAAAAAABAAAAAQAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EAHAAAAAAOcGl4aQAAAAABCAAAADhhdXhDAAAAAHVybjptcGVnOm1wZWdCOmNpY3A6c3lzdGVtczphdXhpbGlhcnk6YWxwaGEAAAAAHmlwbWEAAAAAAAAAAgABBIECAwQAAgSFAwaHAAAAGmlyZWYAAAAAAAAADmF1eGwAAgABAAEAAAA6bWRhdBIACgc4AAYQENACMhMQAABGZ60ckE5LrY+BGAe6DwXTEgAKBBgABhUyCBAATiImmOyk",
	"base64",
);

export const createTestPngBytes = () =>
	Uint8Array.from(
		Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
			"base64",
		),
	);

export const cliTestPayload = {
	version: "1.0",
	config: createCliTestConfig(),
	resources: [
		{
			uid: U.hero,
			type: "image" as const,
			bytes: avif.slice(),
		},
		{
			uid: U.waterArtwork,
			type: "artwork" as const,
			bytes: avif.slice(),
		},
	],
};

export const TestNodeServicesLayer = createNativeEngineImageLayer(
	Effect.sync(() => {
		const engine = process.env.SERAKKI_ENGINE;
		if (engine === undefined)
			throw new Error("Run CLI tests through mise to select SERAKKI_ENGINE.");
		return engine;
	}),
).pipe(Layer.provideMerge(NodeServices.layer));

export const createProjectTestHarness = async (prefix: string) => {
	const temporaryDirectory = await mkdtemp(join(tmpdir(), prefix));
	const catalogPath = join(temporaryDirectory, "projects.json");
	const projectsRoot = join(temporaryDirectory, "projects");
	const repositories = new Set<OwnedStudioProjectRepository>();
	const openRepository = async () => {
		const repository = await Effect.runPromise(
			createFilesystemStudioProjectRepositoryFx({
				catalogPath,
				projectsRoot,
			}).pipe(Effect.provide(TestNodeServicesLayer)),
		);
		repositories.add(repository);
		return repository;
	};
	const closeRepository = async (repository: OwnedStudioProjectRepository) => {
		await Effect.runPromise(repository.closeFx);
		repositories.delete(repository);
	};
	const createProject = (repository: OwnedStudioProjectRepository, projectId = "cli-fixture") =>
		Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: {
					...createCliTestConfig(),
					meta: {
						...createCliTestConfig().meta,
						id: projectId,
					},
				},
				resources: cliTestPayload.resources,
			}),
		);
	return {
		temporaryDirectory,
		catalogPath,
		projectsRoot,
		openRepository,
		closeRepository,
		createProject,
		createExternalProject: async (projectId: string) => {
			const repository = await openRepository();
			const project = await createProject(repository, projectId);
			const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
			await closeRepository(repository);
			if (root === null) throw new Error("Fixture project has no source directory.");
			return root;
		},
		close: async () => {
			for (const repository of repositories) await closeRepository(repository);
			await rm(temporaryDirectory, {
				recursive: true,
				force: true,
			});
		},
	};
};

export type ProjectTestHarness = Awaited<ReturnType<typeof createProjectTestHarness>>;
