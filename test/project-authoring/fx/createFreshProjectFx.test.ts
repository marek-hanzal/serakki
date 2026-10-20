import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { readTestImage } from "~test/image-processing/testImage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import type { ProjectCreationSchema } from "~/project-authoring/schema/ProjectCreationSchema";

import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

import { installTestAvifDecoder } from "~test/game-directory-support/fn/createTestAvifBytes";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";

beforeEach(() => {
	installTestAvifDecoder();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("createFreshProjectFx", () => {
	it("sends one chosen project ID with its exact Hero identity and decodable body to creation", async () => {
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
				Effect.provideService(ProjectRepository, {
					...UnavailableEditorProjectRepository,
					createProjectFx,
				}),
			),
		);

		expect(project.projectId).toBe("game:chosen");
		expect(createProjectFx).toHaveBeenCalledOnce();
		const request = createProjectFx.mock.calls[0]?.[0];
		const hero = request?.resources[0];
		if (request === undefined || hero === undefined)
			throw new Error("Fresh project Hero missing.");
		expect(request.config.meta.id).toBe("game:chosen");
		expect(request.resources).toHaveLength(1);
		expect(hero).toMatchObject({
			uid: request.config.resources.hero,
			type: "image",
		});
		const decoded = await readTestImage(hero.bytes);
		expect(decoded).toMatchObject({
			width: 1,
			height: 1,
		});
		expect(decoded.bytes.length).toBe(4);
	});
});
