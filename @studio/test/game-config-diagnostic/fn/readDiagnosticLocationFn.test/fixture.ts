import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

export const item = studioTestConfig.items[101];
if (item === undefined) throw new Error("Missing fixture Item.");
export const config = prepareGameConfigFn({
	...studioTestConfig,
	items: {
		101: {
			...item,
			interval: [
				{
					uid: 13001,
					intervalMs: 1000,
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
											type: "time",
											timeOfDayMs: 0,
										},
									],
								},
							],
						},
					],
				},
			],
			production: {
				lines: [
					{
						...createLine({
							uid: 13002,
						}),
						runtimeMs: 0,
						ui: "default",
					},
				],
			},
		},
	},
});

export const targetPlanItem = ItemSchema.parse({
	...item,
	interactions: [
		{
			uid: 13005,
			on: "apply" as const,
			selector: {
				type: "item" as const,
				itemUid: 101,
			},
			receiver: {
				type: "roll-set" as const,
				sets: [
					{
						type: "roll" as const,
						weight: 1,
						roll: [
							{
								chance: 50,
								outcome: [
									{
										type: "space" as const,
										space: {
											type: "space" as const,
											spaceUid: 201,
										},
									},
								],
							},
						],
					},
				],
			},
		},
	],
});
