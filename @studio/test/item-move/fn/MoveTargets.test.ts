import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { configFn, itemFn } from "./MoveTargets.test/fixture";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import { readDeleteBlockersFn } from "~studio/item-authoring/fn/readDeleteBlockersFn";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { assertConditionReferencesFx } from "~studio/project-authoring/fx/assertConditionReferencesFx";

it("keeps Production and Interval Move targets distinct from Self through admission and deletion", async () => {
	const outcomesFn = (target: SelectorSchema.Type) =>
		OutcomePlanSchema.parse({
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					roll: [
						{
							chance: 100,
							outcome: [
								{
									type: "move",
									target,
								},
							],
						},
					],
				},
			],
		});
	const config = prepareGameConfigFn(
		configFn(
			{
				101: itemFn(101, {
					title: "A",
					groups: [
						7101,
					],

					production: {
						lines: [
							{
								uid: 7111,
								title: "Move to B",
								runtimeMs: 0,
								ui: "default",
								input: [],
								outcome: outcomesFn({
									type: "item",
									itemUid: 102,
								}),
							},
						],
					},
				}),
				102: itemFn(102, {
					title: "B",
					groups: [
						7101,
					],
				}),
				103: itemFn(103, {
					title: "C",
					interval: [
						{
							uid: 7121,
							intervalMs: 100,
							...outcomesFn({
								type: "group",
								groupUid: 7101,
							}),
						},
					],
				}),
			},
			{
				groups: [
					{
						uid: 7101,
						title: "Goals",
					},
				],
			},
		),
	);
	const targetPath = [
		"items",
		"101",
		"production",
		"lines",
		0,
		"outcome",
		"sets",
		0,
		"roll",
		0,
		"outcome",
		0,
		"target",
		"itemUid",
	];
	const broken = {
		...config,
		itemById: new Map(config.itemById),
		groups: [
			{
				uid: 7101,
				title: "Goals",
			},
		],
	};
	broken.itemById.delete(102);
	expect(
		validateConfigReferencesFn({
			config: broken,
			provenance: {
				itemSourceById: new Map(),
			},
		}),
	).toContainEqual(
		expect.objectContaining({
			reference: "item",
			referenceId: 102,
			path: targetPath,
		}),
	);
	await expect(
		Effect.runPromise(assertConditionReferencesFx(broken, "upsert-item")),
	).rejects.toBeInstanceOf(ProjectRepositoryError);
	expect(
		readDeleteBlockersFn({
			config,
			itemUid: 102,
		}),
	).toContainEqual(
		expect.objectContaining({
			path: targetPath,
			forceDeletable: false,
		}),
	);
});
