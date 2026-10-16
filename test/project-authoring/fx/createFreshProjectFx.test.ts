import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import type { ProjectCreationSchema } from "~/project-authoring/schema/ProjectCreationSchema";

import {
	ProjectRepository,
	type ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import { installTestAvifDecoder } from "~test/game-directory-support/fn/createTestAvifBytes";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";

const createRepository = (
	createProjectFx: ProjectRepositoryService["createProjectFx"],
): ProjectRepositoryService => ({
	...UnusedEditorProjectRepository,
	awaitIdleFx: Effect.void,
	createProjectFx,
	listProjectsFx: Effect.die("Unexpected project list."),
	readProjectFx: () => Effect.die("Unexpected project read."),
	replaceConfigFx: () => Effect.die("Unexpected config save."),
	replaceResourceFx: () => Effect.die("Unexpected resource replacement."),
	deleteItemFx: () => Effect.die("Unexpected item delete."),
	upsertItemFx: () => Effect.die("Unexpected item save."),
});

beforeEach(() => {
	installTestAvifDecoder();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("createFreshProjectFx", () => {
	it("atomically creates one schema-valid empty project with a replaceable hero", async () => {
		const createProjectFx = vi.fn(({ config, resources }: ProjectCreationSchema.Type) =>
			Effect.succeed<ProjectPayloadSchema.Type>({
				projectId: config.meta.id,
				title: config.meta.title,
				version: {
					major: 1,
					minor: 0,
				},
				createdAtMs: 100,
				updatedAtMs: 100,
				revision: 0,
				config: prepareGameConfigFn(config),
				resources: resources.map(({ uid, type, bytes }) => ({
					uid,
					title: uid,
					type,
					size: bytes.byteLength,
					version: "1",
				})),
			}),
		);

		const project = await Effect.runPromise(
			createFreshProjectFx("game:chosen").pipe(
				Effect.provideService(ProjectRepository, createRepository(createProjectFx)),
			),
		);

		expect(project.projectId).toBe("game:chosen");
		expect(project).toMatchObject({
			title: "Untitled project",
			version: {
				major: 1,
				minor: 0,
			},
			revision: 0,
			config: {
				meta: {
					id: project.projectId,
					runtime: "mini",
					board: {
						width: 15,
						height: 9,
					},
				},
				resources: {
					hero: expect.any(String),
				},
				music: {
					playlist: [],
				},
				sfx: {
					events: {},
				},
				start: {
					currentSpace: 0,
					spaces: [],
				},
				itemById: new Map(),
			},
		});
		expect(project.resources).toHaveLength(1);
		expect(createProjectFx).toHaveBeenCalledWith(
			expect.objectContaining({
				version: {
					major: 1,
					minor: 0,
				},
			}),
		);
		expect(project.resources[0]).toMatchObject({
			uid: project.config.resources.hero,
			type: "image",
		});
		const heroBytes = createProjectFx.mock.calls[0]?.[0].resources[0]?.bytes;
		if (heroBytes === undefined) throw new Error("Fresh project Hero missing.");
		expect(await sharp(heroBytes).metadata()).toMatchObject({
			format: "heif",
			compression: "av1",
			width: 1,
			height: 1,
		});
		expect((await sharp(heroBytes).ensureAlpha().raw().toBuffer()).length).toBe(4);
		expect(createProjectFx).toHaveBeenCalledOnce();
	});
});
