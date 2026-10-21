import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import {
	createTestRendererRuntime,
	UnavailableEditorProjectRepository,
} from "~test/support/createTestRendererRuntime";

const createProject = (revision = 0): ProjectPayloadSchema.Type => ({
	projectId: "project",
	title: editorTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: revision + 1,
	revision,
	config: prepareGameConfigFn(editorTestPayload.config),
	resources: editorTestResources,
});

it("rejects a stale form before validation or write and does not publish a fake revision", async () => {
	const replaceConfigFx = vi.fn<ProjectRepository.Service["replaceConfigFx"]>();
	const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
		createResourceFx: () => Effect.die("Unused Game resource."),
		editorProjectRepository: {
			...UnavailableEditorProjectRepository,
			readProjectFx: () => Effect.succeed(createProject(1)),
			replaceConfigFx,
		},
	});
	const projectAtom = EditorProjectAtom("project");
	const releaseFn = atomRegistry.mount(projectAtom);
	atomRegistry.set(projectAtom, {
		project: createProject(1),
	});
	try {
		await expect(
			rendererRuntime.runPromise(
				saveProjectConfigFx({
					config: {
						...editorTestPayload.config,
						meta: {
							...editorTestPayload.config.meta,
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
			editorTestPayload.config.meta.title,
		);
	} finally {
		releaseFn();
		await rendererRuntime.dispose();
		atomRegistry.dispose();
	}
});
