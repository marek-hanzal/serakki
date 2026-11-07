import { Effect } from "effect";
import { expect, it } from "vitest";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

it("guards both memory write paths and dimension edits without blocking unrelated pre-existing invalid origins", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const positioned = ItemSchema.parse({
		...studioTestPayload.config.items.water,
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				lines: [
					createLine({
						outcome: OutcomePlanSchema.parse({
							type: "roll-set",
							sets: [
								{
									type: "roll",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													subject: "item" as const,
													type: "item",
													itemUid: "water",
													quantity: {
														min: 1,
														max: 1,
													},
													target: {
														type: "position",
														spaceUid: "initial",
														x: 1,
														y: 1,
													},
												},
											],
										},
									],
								},
							],
						}),
					}),
				].map((line) => ({
					...line,
					weight: 1,
				})),
			},
		],
		production: undefined,
	});
	const interval = positioned.interval?.[0];
	if (interval === undefined || interval.type !== undefined)
		throw new Error("Missing timer pool");
	const unfinished = ItemSchema.parse({
		...positioned,
		uid: "unfinished",
		interval: [
			{
				...interval,
				lines: interval.lines.map((candidate) => ({
					...candidate,
					...candidate,
					uid: "unfinished:line",
				})),
			},
		],
	});
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			resources: studioTestPayload.resources,
			config: {
				...studioTestPayload.config,
				items: {
					water: {
						...positioned,
						interval: undefined,
					},
					unfinished,
				},
				spaces: [
					{
						...studioTestPayload.config.spaces![0]!,
						width: 1,
						height: 1,
					},
				],
			},
		}),
	);
	const writes = [
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: positioned,
		}),
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: {
				...serializeGameConfigFn(project.config),
				items: {
					water: positioned,
					unfinished,
				},
			},
		}),
	];
	for (const write of writes)
		await expect(Effect.runPromise(write)).rejects.toThrow("Target X must be below 1");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	const unrelated = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...studioTestPayload.config.items.water!,
				title: "Edited water",
			},
		}),
	);
	expect(unrelated.config.itemById.get("unfinished")).toEqual(unfinished);
	const admitted = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: unrelated.revision,
			config: {
				...serializeGameConfigFn(unrelated.config),
				spaces: studioTestPayload.config.spaces,
				items: {
					water: positioned,
					unfinished,
				},
			},
		}),
	);
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: admitted.revision,
				config: {
					...serializeGameConfigFn(admitted.config),
					spaces: project.config.spaces,
				},
			}),
		),
	).rejects.toThrow("Target X must be below 1");
	expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision).toBe(
		admitted.revision,
	);
});
