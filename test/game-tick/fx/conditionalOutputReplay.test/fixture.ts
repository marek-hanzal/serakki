import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { createTemporaryLifetimeTestConfig } from "~test/item-schedule/fx/temporaryLifetime.test/createTemporaryLifetimeTestConfig";

export type OutputPath = "expiry" | "line";

const outcome = (itemId: string, conditional = false) => ({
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
							subject: "item" as const,
							type: "item" as const,
							itemUid: itemId,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							available: conditional ? "condition:blocker" : "condition:daytime",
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
	const line = producer.production!.lines[0];
	const localLogic = {
		conditions: [
			...timeConditions.conditions,
			{
				uid: "condition:blocker",
				title: "Blocker present",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "ruleset:blocker",
					title: "Blocker present",
					children: [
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
				...base.meta.defaultSpaceSize,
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
				...timeConditions,
				...base.items.temporaryPlain,
				interval: [
					{
						uid: "phase",
						intervalMs: markerDuration,
						lines: [
							{
								uid: "expiry:temporaryPlain",
								title: "Expiry",
								description: "Expiry",
								input: [],
								outcome: outcome("blocker"),
								weight: 1,
							},
						],
					},
				],
				...localLogic,
			},
			temporaryOutput: {
				...timeConditions,
				...base.items.temporaryOutput,
				interval: [
					{
						uid: "phase",
						intervalMs: 600,
						lines: [
							{
								uid: "expiry:temporaryOutput",
								title: "Expiry",
								description: "Expiry",
								input: [],
								outcome: outcome("result", true),
								weight: 1,
							},
						],
					},
				],
				...localLogic,
			},
			producer: {
				...timeConditions,
				...producer,
				production: {
					...producer.production!,
					lines: [
						{
							...producer.production!.lines[0],
							...line,
							input: [],
							outcome: path === "line" ? outcome("result", true) : undefined,
							uid: producer.production!.lines[0].uid,
							runtimeMs: 600,
						},
					],
				},

				...localLogic,
			},
		},
	});
	const endingLines = [
		readTimerLinesFn(
			config.items.temporaryPlain.interval?.find((timer) => timer.uid === "phase"),
		)![0],
		readTimerLinesFn(
			config.items.temporaryOutput.interval?.find((timer) => timer.uid === "phase"),
		)![0],
	];
	for (const ending of endingLines)
		for (const set of readOutcomeSetsFn(ending.outcome) ?? {
			type: "roll-set",
			sets: [],
		})
			for (const roll of readOutcomeRollsFn(set))
				roll.outcome.unshift({
					type: "remove",
				});
	return config;
};
