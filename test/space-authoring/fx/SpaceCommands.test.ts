import { requireReactionLinesFn } from "~test/reaction/support/requireReactionLinesFn";
import { Effect } from "effect";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { expect, it, vi } from "vitest";
import { copySpaceFn } from "~/space-authoring/fn/copySpaceFn";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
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
		conditions: timeConditions.conditions,
		reactions: [
			{
				uid: "reaction",
				title: "Reaction",
				conditionUid: "condition:daytime",
				lines: [
					{
						uid: "line:original",
						title: "Line",
						input: [],
						weight: 2,
					},
				],
			},
		],
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				lines: [
					{
						uid: "line:original:interval",
						title: "Line",
						input: [],
						weight: 3,
					},
				],
			},
			{
				uid: "phase",
				intervalMs: 100,
				lines: [
					{
						uid: "line:original:lifetime:2",
						title: "Line",
						input: [],
						weight: 4,
					},
				],
			},
		],
	});
	let previous = original;
	const lineUids = new Set([
		requireReactionLinesFn(original.reactions?.[0])[0].uid,
	]);
	for (let generation = 0; generation < 8; generation += 1) {
		const copied = SpaceSchema.parse(copySpaceFn(previous, `copy-${generation}`));
		const lineUid = requireReactionLinesFn(copied.reactions?.[0])[0].uid;
		expect(lineUids.has(lineUid)).toBe(false);
		expect(lineUid.length).toBeLessThan(128);
		expect(copied.conditions).toEqual(original.conditions);
		expect(copied.reactions).toEqual([
			{
				...original.reactions?.[0],
				lines: [
					{
						...requireReactionLinesFn(original.reactions?.[0])[0],
						uid: lineUid,
						weight: 2,
					},
				],
			},
		]);
		for (const [timerIndex, timer] of (copied.interval ?? []).entries()) {
			const candidate = readTimerLinesFn(timer)![0];
			expect(lineUids.has(candidate.uid)).toBe(false);
			expect(candidate.uid).not.toBe(lineUid);
			expect(timer).toEqual({
				...original.interval?.[timerIndex],
				lines: [
					{
						...readTimerLinesFn(original.interval?.[timerIndex])![0],
						uid: candidate.uid,
					},
				],
			});
			lineUids.add(candidate.uid);
		}
		lineUids.add(lineUid);
		previous = copied;
	}
	expect(requireReactionLinesFn(original.reactions?.[0])[0].uid).toBe("line:original");
});
