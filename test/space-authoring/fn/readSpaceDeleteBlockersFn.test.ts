import { timeConditions } from "~test/condition/support/timeConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { expect, it } from "vitest";
import { readSpaceDeleteBlockersFn } from "~/space-authoring/fn/readSpaceDeleteBlockersFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	createLine,
	createProducerItem,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("blocks deleting a generated-room space referenced by Production, interaction output and receiver transport", () => {
	const space = {
		type: "inventory",
		spaceUid: "interior",
	};
	const outcome = OutcomePlanSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				roll: [
					{
						chance: 1,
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
			A: {
				...timeConditions,
				...createProducerItem({
					id: "A",
				}),
				production: {
					maxQueueSize: 1,
					lines: [
						{
							...createLine({
								uid: "line:production",
								outcome,
							}),
							uid: "line:test",
							runtimeMs: 0,
							ui: "default",
						},
					],
				},
				interactions: [
					{
						uid: "interaction:80cb8a8b7408a50a86cc8549",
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
											chance: 1,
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
	expect(blockers.map(({ path }) => path)).toEqual(
		expect.arrayContaining([
			[
				"items",
				"A",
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
				"A",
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
				"A",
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
