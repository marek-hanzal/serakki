import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { expect, it } from "vitest";
import { readSpaceDeleteBlockersFn } from "~/space-authoring/fn/readSpaceDeleteBlockersFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	createLine,
	createProducerItem,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("blocks deleting a generated-room space referenced by a Line, merge output and receiver transport", () => {
	const space = {
		type: "inventory",
		spaceUid: "interior",
	};
	const outcome = OutcomeTableSchema.parse([
		{
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "space",
							space,
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	]);
	const config = GameConfigSchema.parse({
		...studioTestConfig,
		items: {
			A: {
				...constantConditions,
				...createProducerItem({
					id: "A",
				}),
				merge: [
					{
						action: "space",
						space,
						effect: "keep",
						outcome,
					},
				],
				lines: [
					createLine({
						outcome,
					}),
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "line:test",
							lineUid: "line:test",
							runtimeMs: 0,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				mask: [],
				uid: "interior",
				title: "Interior",
				width: 1,
				height: 1,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "initial",
			initialSpaceUids: [
				"initial",
			],
		},
	});
	const blockers = readSpaceDeleteBlockersFn(prepareGameConfigFn(config), "interior");
	const tail = [
		0,
		"roll",
		0,
		"outcome",
		0,
		"space",
		"spaceUid",
	];
	expect(blockers.map(({ path }) => path)).toEqual(
		expect.arrayContaining([
			[
				"items",
				"A",
				"lines",
				0,
				"outcome",
				...tail,
			],
			[
				"items",
				"A",
				"merge",
				0,
				"outcome",
				...tail,
			],
			[
				"items",
				"A",
				"merge",
				0,
				"space",
				"spaceUid",
			],
		]),
	);
	expect(blockers).toHaveLength(3);
});
