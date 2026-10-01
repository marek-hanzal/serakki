import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import type { Project } from "~/project-authoring/type/Project";
import {
	ProjectRepository,
	type ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import { installTestPngDecoder } from "~test/serapack-support/fn/createTestPngBytes";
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
	installTestPngDecoder();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("createFreshProjectFx", () => {
	it("atomically creates one schema-valid empty project with a replaceable hero", async () => {
		const createProjectFx = vi.fn(
			({ config, resources }: ProjectRepository.CreateProjectProps) =>
				Effect.succeed<Project>({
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
		expect(createProjectFx.mock.calls[0]?.[0].resources[0]?.bytes.slice(0, 8)).toEqual(
			Uint8Array.from([
				137,
				80,
				78,
				71,
				13,
				10,
				26,
				10,
			]),
		);
		expect(createProjectFx).toHaveBeenCalledOnce();
	});
});
