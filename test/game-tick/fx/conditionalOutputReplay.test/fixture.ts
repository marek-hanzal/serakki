import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTemporaryLifetimeTestConfig } from "~test/item-schedule/fx/temporaryLifetime.test/createTemporaryLifetimeTestConfig";

export type OutputPath = "expiry" | "line" | "deferred-depletion" | "immediate-depletion";

const outcome = (itemId: string, conditional = false) => [
	{
		weight: 1,
		...constantOutcomeConditions,
		roll: [
			{
				type: "guaranteed",
				outcome: [
					{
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
];

export const createConfig = (path: OutputPath, markerDuration = 500) => {
	const base = createTemporaryLifetimeTestConfig();
	const producer = base.items.producer;
	const line = producer.lines[0];
	const config = GameConfigSchema.parse({
		...base,
		ruleSets: [
			...base.ruleSets,
			{
				uid: "ruleset:blocker",
				title: "Blocker present",
				rules: [
					{
						type: "exists",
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
			},
		],
		conditions: [
			...base.conditions,
			{
				uid: "condition:blocker",
				title: "Blocker present",
				ruleSets: [
					{
						ruleSetUid: "ruleset:blocker",
						not: false,
					},
				],
			},
		],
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
			},
			temporaryOutput: {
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
			},
			payer: {
				...base.items.blocker,
				uid: "payer",
				lines: [
					{
						...constantLineConditions,
						uid: "payer:termination",
						title: "Payer termination",
						input: [],
						outcome: outcome("result", true),
					},
				],
				units: {
					amount: 1,
					lines: [
						{
							lineUid: "payer:termination",
							weight: 1,
						},
					],
				},
			},
			producer: {
				...producer,
				production: {
					maxQueueSize: 2,
					lines: [
						{
							...producer.production!.lines[0],
							runtimeMs: 600,
						},
						{
							...producer.production!.lines[0],
							uid: "spend",
							lineUid: "spend",
						},
					],
				},
				units:
					path === "deferred-depletion"
						? {
								amount: 1,
								lines: [
									{
										lineUid: "producer:termination",
										weight: 1,
									},
								],
							}
						: undefined,
				lines: [
					...(path === "deferred-depletion"
						? [
								{
									...constantLineConditions,
									uid: "producer:termination",
									title: "Producer termination",
									input: [],
									outcome: outcome("result", true),
								},
							]
						: []),
					{
						...constantLineConditions,
						...line,
						input:
							path === "deferred-depletion"
								? [
										{
											type: "units" as const,
											query: {
												distance: "self" as const,
												selector: {
													type: "item" as const,
													itemUid: "producer",
												},
											},
											units: {
												from: "self" as const,
												cost: 1,
											},
										},
									]
								: [],
						outcome: path === "line" ? outcome("result", true) : undefined,
					},
					{
						...line,
						uid: "spend",
						outcome: undefined,
						input: [
							{
								type: "units",
								query: {
									distance: "close",
									selector: {
										type: "item",
										itemUid: "payer",
									},
								},
								units: {
									from: "target",
									cost: 1,
								},
							},
						],
					},
				],
			},
		},
	});
	const endingLines = [
		config.items.temporaryPlain.lines[0],
		config.items.temporaryOutput.lines[0],
		config.items.payer.lines[0],
		...config.items.producer.lines.filter(
			(definition) => definition.uid === "producer:termination",
		),
	];
	for (const ending of endingLines)
		for (const set of ending.outcome ?? [])
			for (const roll of set.roll)
				roll.outcome.unshift({
					type: "remove",
					...constantOutcomeConditions,
				});
	return config;
};
