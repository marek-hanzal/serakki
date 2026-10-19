import { Effect } from "effect";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { expect, it, vi } from "vitest";
import { copyTemplateFx } from "~/template-authoring/fx/copyTemplateFx";
import { deleteTemplateFx } from "~/template-authoring/fx/deleteTemplateFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
const write = vi.hoisted(() => vi.fn());
vi.mock("~/project-authoring/fx/saveProjectConfigFx", () => ({
	saveProjectConfigFx: (props: unknown) => Effect.sync(() => write(props)),
}));
it("copies with host identity, revision-pinned persistence and independent board placements", async () => {
	const project = ProjectPayloadSchema.parse({
		projectId: "project",
		title: editorTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		revision: 1,
		createdAtMs: 1,
		updatedAtMs: 1,
		config: editorTestConfig,
		resources: editorTestResources,
	});
	const original = structuredClone(project.config.templates?.[0]);
	if (!original) throw Error("Missing Template.");
	write.mockClear();
	const uid = await Effect.runPromise(
		copyTemplateFx(project, original.uid).pipe(
			Effect.provideService(RuntimeIdentityFx, Effect.succeed("selected-copy")),
			Effect.provide(TestRendererLayer),
		),
	);
	expect(uid).toBe("selected-copy");
	const saved = write.mock.lastCall?.[0];
	expect(saved.expectedRevision).toBe(project.revision);
	const copy = saved.config.templates.at(-1);
	expect(copy).toEqual({
		...original,
		uid,
		title: `${original.title} (copy)`,
	});
	expect(copy.board).not.toBe(project.config.templates?.[0]?.board);
	expect(project.config.templates?.[0]).toEqual(original);
});
it("rejects referenced deletion before persistence", async () => {
	const project = ProjectPayloadSchema.parse({
		projectId: "project",
		title: editorTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		revision: 1,
		createdAtMs: 1,
		updatedAtMs: 1,
		config: editorTestConfig,
		resources: editorTestResources,
	});
	write.mockClear();
	await expect(
		Effect.runPromise(
			deleteTemplateFx(project, "initial").pipe(Effect.provide(TestRendererLayer)),
		),
	).rejects.toBeInstanceOf(ProjectOperationError);
	expect(write).not.toHaveBeenCalled();
});
