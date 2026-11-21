import { Effect } from "effect";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { expect, it, vi } from "vitest";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { copySpaceFx } from "~studio/space-authoring/fx/copySpaceFx";
import { deleteSpaceFx } from "~studio/space-authoring/fx/deleteSpaceFx";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
const write = vi.hoisted(() => vi.fn());
vi.mock("~studio/project-authoring/fx/saveProjectConfigFx", () => ({
	saveProjectConfigFx: (props: unknown) => Effect.sync(() => write(props)),
}));
it("copies with a fresh unoccupied numeric identity, revision-pinned persistence and independent board placements", async () => {
	const project = ProjectPayloadSchema.parse({
		projectId: "project",
		title: studioTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		revision: 1,
		createdAtMs: 1,
		updatedAtMs: 1,
		config: studioTestConfig,
		resources: studioTestResources,
	});
	const original = structuredClone(project.config.spaces?.[0]);
	if (!original) throw Error("Missing Space.");
	write.mockClear();
	const uid = await Effect.runPromise(
		copySpaceFx(project, original.uid).pipe(Effect.provide(TestRendererLayer)),
	);
	expect(Number.isInteger(uid) && uid > 0 && uid <= 0xffff_ffff).toBe(true);
	expect(project.config.spaces.some((row) => row.uid === uid)).toBe(false);
	const saved = write.mock.lastCall?.[0];
	expect(saved.expectedRevision).toBe(project.revision);
	const copy = saved.config.spaces.at(-1);
	expect(copy).toEqual({
		...serializeGameConfigFn(project.config).spaces[0],
		uid,
		title: expect.any(String),
	});
	expect(copy.board).not.toBe(project.config.spaces?.[0]?.board);
	expect(project.config.spaces?.[0]).toEqual(original);
});
it("rejects referenced deletion before persistence", async () => {
	const project = ProjectPayloadSchema.parse({
		projectId: "project",
		title: studioTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		revision: 1,
		createdAtMs: 1,
		updatedAtMs: 1,
		config: studioTestConfig,
		resources: studioTestResources,
	});
	write.mockClear();
	await expect(
		Effect.runPromise(deleteSpaceFx(project, 201).pipe(Effect.provide(TestRendererLayer))),
	).rejects.toBeInstanceOf(ProjectOperationError);
	expect(write).not.toHaveBeenCalled();
});
