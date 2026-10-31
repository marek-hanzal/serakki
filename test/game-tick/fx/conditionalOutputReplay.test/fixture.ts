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
	return GameConfigSchema.parse({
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
						trigger: "item-termination",
						terminationCause: "expired" as const,
						runtimeMs: 0,
						input: [],
						outcome: outcome("blocker"),
					},
				],
				lifetime: {
					enable: true,
					rules: [],
					durationMs: markerDuration,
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
						trigger: "item-termination",
						terminationCause: "expired" as const,
						runtimeMs: 0,
						input: [],
						outcome: outcome("result", true),
					},
				],
				lifetime: {
					enable: true,
					rules: [],
					durationMs: 600,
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
						trigger: "item-termination",
						terminationCause: "depleted" as const,
						runtimeMs: 0,
						input: [],
						outcome: outcome("result", true),
					},
				],
				units: {
					amount: 1,
				},
			},
			producer: {
				...producer,
				maxQueueSize: 2,
				units:
					path === "deferred-depletion"
						? {
								amount: 1,
							}
						: undefined,
				lines: [
					...(path === "deferred-depletion"
						? [
								{
									...constantLineConditions,
									uid: "producer:termination",
									title: "Producer termination",
									trigger: "item-termination" as const,
									terminationCause: "depleted" as const,
									runtimeMs: 0,
									input: [],
									outcome: outcome("result", true),
								},
							]
						: []),
					{
						...constantLineConditions,
						...line,
						runtimeMs: 600,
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
};
