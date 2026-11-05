import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";

it("rejects dangling spawn targets on Save and protects remote target definitions from Force Delete", async () => {
	const source = structuredClone(studioTestPayload.config);
	const line = LineSchema.parse({
		uid: "spawn",
		title: "Spawn",
		...constantLineConditions,
		input: [],
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					...constantOutcomeConditions,
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "item",
									subject: "item",
									itemUid: "water",
									placement: "drop",
									quantity: {
										min: 2,
										max: 2,
									},
									target: {
										type: "space",
										spaceUid: source.spaces[0]!.uid,
										selector: {
											type: "item",
											itemUid: "receiver",
										},
									},
									...constantOutcomeConditions,
								},
							],
						},
					],
				},
			],
		},
	});
	const config = GameConfigSchema.parse({
		...source,
		items: {
			water: {
				...source.items.water,
				lines: [
					line,
				],
			},
			receiver: {
				...source.items.water,
				uid: "receiver",
				lines: [],
				title: "Receiver",
			},
		},
	});
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const saved = await Effect.runPromise(
		repository.createProjectFx({
			...studioTestPayload,
			config,
			version: {
				major: 1,
				minor: 0,
			},
		}),
	);
	expect(
		readDeleteBlockersFn({
			config: saved.config,
			itemUid: "receiver",
		}),
	).toContainEqual(
		expect.objectContaining({
			forceDeletable: false,
		}),
	);
	await expect(
		Effect.runPromise(
			repository.deleteItemFx({
				projectId: saved.projectId,
				expectedRevision: saved.revision,
				itemUid: "receiver",
				force: true,
			}),
		),
	).rejects.toThrow();
	const invalid = structuredClone(config.items.water);
	readOutcomeRollsFn(readOutcomeSetsFn(invalid.lines[0]!.outcome!)[0]!)[0]!.outcome[0] = {
		type: "item",
		subject: "item",
		itemUid: "water",
		placement: "drop",
		quantity: {
			min: 2,
			max: 2,
		},
		target: {
			type: "space",
			spaceUid: source.spaces[0]!.uid,
			selector: {
				type: "item",
				itemUid: "missing",
			},
		},
		...constantOutcomeConditions,
	};
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: saved.projectId,
				expectedRevision: saved.revision,
				item: invalid,
			}),
		),
	).rejects.toThrow("target.selector.itemUid");
	expect(await Effect.runPromise(repository.readProjectFx(saved.projectId))).toEqual(saved);
});
