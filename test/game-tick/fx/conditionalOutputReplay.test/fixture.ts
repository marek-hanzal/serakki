import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTemporaryLifetimeTestConfig } from "~test/item-schedule/fx/temporaryLifetime.test/createTemporaryLifetimeTestConfig";

export type OutputPath = "expiry" | "line";

const outcome = (itemId: string, conditional = false) => ({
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
							subject: "item" as const,
							type: "item" as const,
							itemUid: itemId,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							...constantOutcomeConditions,
							enable: conditional
								? "condition:blocker"
								: constantOutcomeConditions.enable,
						},
					],
				},
			],
		},
	],
});

export const createConfig = (path: OutputPath, markerDuration = 500) => {
	const base = createTemporaryLifetimeTestConfig();
	const producer = base.items.producer;
	const line = producer.lines[0];
	const localLogic = {
		conditions: [
			...constantConditions.conditions,
			{
				uid: "condition:blocker",
				title: "Blocker present",
				ruleSets: [
					{
						uid: "ruleset:blocker",
						title: "Blocker present",
						rules: [
							{
								type: "range",
								min: 1,
								not: false,
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: "blocker",
									},
								},
							},
						],
						not: false,
					},
				],
			},
		],
	} satisfies Pick<ItemSchema.Type, "conditions">;

	const config = GameConfigSchema.parse({
		...base,

		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "home",
				title: "Start",
				...base.meta.board,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "home",
			initialSpaceUids: [
				"home",
			],
		},
		items: {
			...base.items,
			temporaryPlain: {
				...constantConditions,
				...base.items.temporaryPlain,
				lines: [
					{
						...constantLineConditions,
						uid: "expiry:temporaryPlain",
						title: "Expiry",
						description: "Expiry",
						input: [],
						outcome: outcome("blocker"),
					},
				],
				lifetime: {
					durationMs: markerDuration,
					lines: [
						{
							lineUid: "expiry:temporaryPlain",
							weight: 1,
						},
					],
				},

				...localLogic,
			},
			temporaryOutput: {
				...constantConditions,
				...base.items.temporaryOutput,
				lines: [
					{
						...constantLineConditions,
						uid: "expiry:temporaryOutput",
						title: "Expiry",
						description: "Expiry",
						input: [],
						outcome: outcome("result", true),
					},
				],
				lifetime: {
					durationMs: 600,
					lines: [
						{
							lineUid: "expiry:temporaryOutput",
							weight: 1,
						},
					],
				},

				...localLogic,
			},
			producer: {
				...constantConditions,
				...producer,
				production: {
					...producer.production!,
					lines: [
						{
							...producer.production!.lines[0],
							runtimeMs: 600,
						},
					],
				},
				lines: [
					{
						...constantLineConditions,
						...line,
						input: [],
						outcome: path === "line" ? outcome("result", true) : undefined,
					},
				],

				...localLogic,
			},
		},
	});
	const endingLines = [
		config.items.temporaryPlain.lines[0],
		config.items.temporaryOutput.lines[0],
	];
	for (const ending of endingLines)
		for (const set of readOutcomeSetsFn(ending.outcome) ?? {
			type: "roll-set",
			sets: [],
		})
			for (const roll of readOutcomeRollsFn(set))
				roll.outcome.unshift({
					type: "remove",
					...constantOutcomeConditions,
				});
	return config;
};
