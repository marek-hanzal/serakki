import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	createTestRendererRuntime,
	UnavailableStudioProjectRepository,
} from "~test/support/createTestRendererRuntime";

const createProject = (revision = 0): ProjectPayloadSchema.Type => ({
	projectId: "project",
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: revision + 1,
	revision,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
});

it("rejects a stale form before validation or write and does not publish a fake revision", async () => {
	const replaceConfigFx = vi.fn<ProjectRepository.Service["replaceConfigFx"]>();
	const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
		createResourceFx: () => Effect.die("Unused Game resource."),
		studioProjectRepository: {
			...UnavailableStudioProjectRepository,
			readProjectFx: () => Effect.succeed(createProject(1)),
			replaceConfigFx,
		},
	});
	const projectAtom = StudioProjectAtom("project");
	const releaseFn = atomRegistry.mount(projectAtom);
	atomRegistry.set(projectAtom, {
		project: createProject(1),
	});
	try {
		await expect(
			rendererRuntime.runPromise(
				saveProjectConfigFx({
					config: {
						...studioTestPayload.config,
						meta: {
							...studioTestPayload.config.meta,
							title: "Stale edit",
						},
					},
					expectedRevision: 0,
					projectId: "project",
				}),
			),
		).rejects.toMatchObject({
			reason: "revision-conflict",
		});
		expect(replaceConfigFx).not.toHaveBeenCalled();
		expect(atomRegistry.get(projectAtom)?.revision).toBe(1);
		expect(atomRegistry.get(projectAtom)?.config.meta.title).toBe(
			studioTestPayload.config.meta.title,
		);
	} finally {
		releaseFn();
		await rendererRuntime.dispose();
		atomRegistry.dispose();
	}
});
