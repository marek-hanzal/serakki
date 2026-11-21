import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { expect, it } from "vitest";
import { readSpaceDeleteBlockersFn } from "~studio/space-authoring/fn/readSpaceDeleteBlockersFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	createLine,
	createProducerItem,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("blocks deleting a generated-room space referenced by Production, interaction output and receiver transport", () => {
	const space = {
		type: "inventory",
		spaceUid: 12002,
	};
	const outcome = OutcomePlanSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				roll: [
					{
						chance: 100,
						outcome: [
							{
								type: "space",
								space,
							},
						],
					},
				],
			},
		],
	});
	const config = GameConfigSchema.parse({
		...studioTestConfig,
		items: {
			102: {
				...createProducerItem({
					uid: 102,
					lines: [],
				}),
				production: {
					lines: [
						{
							...createLine({
								uid: 13006,
								outcome,
							}),
							uid: 13007,
							runtimeMs: 0,
							ui: "default",
						},
					],
				},
				interactions: [
					{
						uid: 13008,
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: {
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
													type: "item",
													subject: "self",
													placement: "drop",
													destination:
														typeof space === "object" &&
														space.type === "inventory"
															? {
																	...space,
																	owner: "interaction-target" as const,
																}
															: space,
												},
											],
										},
									],
								},
							],
						},
						receiver: outcome,
					},
				],
			},
		},
		spaces: [
			{
				atmosphereUid: 301,
				mask: [],
				uid: 12002,
				title: "Interior",
				width: 1,
				height: 1,
				board: [],
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: 201,
			initialSpaceUids: [
				201,
			],
		},
	});
	const blockers = readSpaceDeleteBlockersFn(prepareGameConfigFn(config), 12002);
	expect(blockers.map(({ path }) => path)).toEqual(
		expect.arrayContaining([
			[
				"items",
				"102",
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
				"space",
				"spaceUid",
			],
			[
				"items",
				"102",
				"interactions",
				0,
				"dragged",
				"sets",
				0,
				"roll",
				0,
				"outcome",
				0,
				"destination",
				"spaceUid",
			],
			[
				"items",
				"102",
				"interactions",
				0,
				"receiver",
				"sets",
				0,
				"roll",
				0,
				"outcome",
				0,
				"space",
				"spaceUid",
			],
		]),
	);
	expect(blockers).toHaveLength(3);
});
