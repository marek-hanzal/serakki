import { Effect } from "effect";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { expect, it, vi } from "vitest";
import { copySpaceFn } from "~/space-authoring/fn/copySpaceFn";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { copySpaceFx } from "~/space-authoring/fx/copySpaceFx";
import { deleteSpaceFx } from "~/space-authoring/fx/deleteSpaceFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
const write = vi.hoisted(() => vi.fn());
vi.mock("~/project-authoring/fx/saveProjectConfigFx", () => ({
	saveProjectConfigFx: (props: unknown) => Effect.sync(() => write(props)),
}));
it("copies with host identity, revision-pinned persistence and independent board placements", async () => {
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
		copySpaceFx(project, original.uid).pipe(
			Effect.provideService(RuntimeIdentityFx, Effect.succeed("selected-copy")),
			Effect.provide(TestRendererLayer),
		),
	);
	expect(uid).toBe("selected-copy");
	const saved = write.mock.lastCall?.[0];
	expect(saved.expectedRevision).toBe(project.revision);
	const copy = saved.config.spaces.at(-1);
	expect(copy).toEqual({
		...original,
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
		Effect.runPromise(
			deleteSpaceFx(project, "initial").pipe(Effect.provide(TestRendererLayer)),
		),
	).rejects.toBeInstanceOf(ProjectOperationError);
	expect(write).not.toHaveBeenCalled();
});

it("copies independent Space Lines with fresh global UIDs while retaining every consumer binding", () => {
	const original = SpaceSchema.parse({
		uid: "original",
		title: "Original",
		atmosphereUid: "off",
		width: 3,
		height: 3,
		board: [],
		ruleSets: constantConditions.ruleSets,
		conditions: constantConditions.conditions,
		lines: [
			{
				uid: "line:original",
				title: "Line",
				...constantLineConditions,
				input: [],
			},
		],
		reactions: [
			{
				uid: "reaction",
				title: "Reaction",
				conditionUid: "condition:always",
				lines: [
					{
						lineUid: "line:original",
						weight: 2,
					},
				],
			},
		],
		interval: {
			intervalMs: 100,
			lines: [
				{
					lineUid: "line:original",
					weight: 3,
				},
			],
		},
		lifetime: {
			durationMs: 100,
			lines: [
				{
					lineUid: "line:original",
					weight: 4,
				},
			],
		},
	});
	const copied = copySpaceFn(original, "copy");
	const lineUid = copied.lines[0].uid;
	expect(lineUid).not.toBe(original.lines[0].uid);
	expect(copied.reactions?.[0].lines).toEqual([
		{
			lineUid,
			weight: 2,
		},
	]);
	expect(copied.interval?.lines).toEqual([
		{
			lineUid,
			weight: 3,
		},
	]);
	expect(copied.lifetime?.lines).toEqual([
		{
			lineUid,
			weight: 4,
		},
	]);
	expect(original.lines[0].uid).toBe("line:original");
});
