import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { expect, it } from "vitest";
import { readTemplateDeleteBlockersFn } from "~/template-authoring/fn/readTemplateDeleteBlockersFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	createLine,
	createProducerItem,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("blocks deleting a generated-room template referenced by a Line, merge output and receiver transport", () => {
	const space = {
		type: "inventory",
		templateUid: "interior",
	};
	const outcome = OutcomeTableSchema.parse([
		{
			rules: [],
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "space",
							space,
							rules: [],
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
				...createProducerItem({
					id: "A",
				}),
				lines: [
					createLine({
						outcome,
					}),
				],
				merge: [
					{
						action: "space",
						space,
						effect: "keep",
						outcome,
					},
				],
			},
		},
		templates: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "interior",
				title: "Interior",
				width: 1,
				height: 1,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpace: 0,
			spaces: [],
		},
	});
	const blockers = readTemplateDeleteBlockersFn(prepareGameConfigFn(config), "interior");
	const tail = [
		0,
		"roll",
		0,
		"outcome",
		0,
		"space",
		"templateUid",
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
				"templateUid",
			],
		]),
	);
	expect(blockers).toHaveLength(3);
});
