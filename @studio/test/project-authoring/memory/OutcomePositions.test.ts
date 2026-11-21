import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import {
	studioTestPayload,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";

it("guards both memory write paths and dimension edits without blocking unrelated pre-existing invalid origins", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const positioned = ItemSchema.parse({
		...studioTestPayload.config.items[U.water],
		interval: [
			{
				uid: 2001,
				intervalMs: 100,
				...OutcomePlanSchema.parse({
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
											itemUid: U.water,
											quantity: {
												min: 1,
												max: 1,
											},
											target: {
												type: "position",
												spaceUid: U.initial,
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
			},
		],
		production: undefined,
	});
	const interval = positioned.interval?.[0];
	if (interval === undefined) throw new Error("Missing timer pool");
	const unfinished = ItemSchema.parse({
		...positioned,
		uid: 2002,
		...timeConditions({
			daytime: 2004,
			daytimeRuleSet: 2005,
			nighttime: 2006,
			nighttimeRuleSet: 2007,
		}),
		interval: [
			{
				...interval,
				uid: 2003,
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
					[U.water]: {
						...positioned,
						interval: undefined,
					},
					[2002]: unfinished,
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
					[U.water]: positioned,
					[2002]: unfinished,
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
				...studioTestPayload.config.items[U.water]!,
				title: "Edited water",
			},
		}),
	);
	expect(unrelated.config.itemById.get(2002)).toEqual(unfinished);
	const admitted = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: unrelated.revision,
			config: {
				...serializeGameConfigFn(unrelated.config),
				spaces: studioTestPayload.config.spaces,
				items: {
					[U.water]: positioned,
					[2002]: unfinished,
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
					spaces: serializeGameConfigFn(project.config).spaces,
				},
			}),
		),
	).rejects.toThrow("Target X must be below 1");
	expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision).toBe(
		admitted.revision,
	);
});
