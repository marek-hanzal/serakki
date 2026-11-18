import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import {
	configFn,
	expiryLineFn,
	itemFn,
	lineFn,
	outputFn,
	queryFn,
} from "../../fn/compileGraphFactsFn.test/fixtures";
import { projectFn } from "../createProjectGraphFx.test/fixtures";

const referenceCatalog = {
	conditions: [
		...timeConditions({
			daytime: 3101,
			daytimeRuleSet: 3102,
			nighttime: 3103,
			nighttimeRuleSet: 3104,
		}).conditions,
		{
			uid: 3301,
			title: "Reference guard",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: 3302,
				title: "Reference guard",
				children: [
					{
						type: "range",
						min: 1,
						query: queryFn(317),
					},
				],
				not: false,
			},
		},
	],
};

export const auditProjectFn = () => ({
	...projectFn([]),
	config: prepareGameConfigFn(
		configFn(
			{
				318: itemFn(318, {
					title: "root",
					...referenceCatalog,
					production: {
						lines: [
							lineFn(501, {
								title: "grow",
								description: "grow",
								outcome: {
									type: "roll-set",
									sets: [
										{
											...outputFn(314).sets[0],
											available: 3301,
										},
									],
								},
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
				314: itemFn(314, {
					title: "middle",
					production: {
						lines: [
							lineFn(502, {
								title: "finish",
								description: "finish",
								outcome: outputFn(308),
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
				308: itemFn(308, {
					title: "finished",
				}),
				307: itemFn(307, {
					title: "factory",
					production: {
						lines: [
							lineFn(503, {
								title: "build",
								description: "build",
								input: [
									{
										type: "materials",
										query: queryFn(313),
										quantity: 1,
									},
								],
								outcome: outputFn(315),
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
				313: itemFn(313, {
					title: "material",
				}),
				315: itemFn(315, {
					title: "product",
				}),
				317: itemFn(317, {
					title: "reference",
					artwork: {
						scale: 0.8,
						materialUid: 901,
						alternatives: [
							{
								conditionUid: 101268,
								materialUid: 901,
							},
						],
					},
				}),
				309: itemFn(309, {
					title: "forgotten",
				}),
				310: itemFn(310, {
					title: "forgottenOther",
				}),
				319: itemFn(319, {
					title: "templateOnly",
				}),
				303: itemFn(303, {
					title: "cycleA",
					production: {
						lines: [
							lineFn(504, {
								title: "cycle-a",
								description: "cycle-a",
								outcome: outputFn(304),
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
				304: itemFn(304, {
					title: "cycleB",
					production: {
						lines: [
							lineFn(505, {
								title: "cycle-b",
								description: "cycle-b",
								outcome: outputFn(303),
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
			},
			{
				spaces: [
					{
						atmosphereUid: 701,
						mask: [],
						uid: 201,
						title: "Initial",
						width: 4,
						height: 2,
						board: [
							{
								itemUid: 318,
								x: 0,
								y: 0,
							},
							{
								itemUid: 307,
								x: 1,
								y: 0,
							},
						],
					},
					{
						atmosphereUid: 701,
						mask: [],
						uid: 202,
						title: "Unused",
						width: 4,
						height: 2,
						board: [
							{
								itemUid: 319,
								x: 0,
								y: 0,
							},
						],
					},
				],
			},
		),
	),
});

export const factualAuditProjectFn = () => ({
	...projectFn([]),
	config: prepareGameConfigFn(
		configFn(
			{
				305: itemFn(305, {
					title: "emptyClock",
					interval: [
						{
							uid: 805,
							intervalMs: 100,
							type: "sequence",
							outcome: [],
						},
					],
				}),
				306: itemFn(306, {
					title: "emptyLine",
					production: {
						lines: [
							lineFn(506, {
								title: "empty",
								description: "empty",
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
				301: itemFn(301, {
					title: "activeClock",
					production: {
						lines: [
							{
								...expiryLineFn(507, outputFn(315)),
								title: "activeClock-expiry",
								description: "activeClock-expiry",
							},
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
					interval: [
						{
							uid: 801,
							intervalMs: 100,
							type: "sequence",
							outcome: [],
						},
					],
				}),
				315: itemFn(315, {
					title: "product",
				}),
				302: itemFn(302, {
					title: "battery",
					interval: [
						{
							uid: 802,
							intervalMs: 100,
							type: "sequence",
							outcome: [],
						},
					],
				}),
				307: itemFn(307, {
					title: "factory",
					...referenceCatalog,
					production: {
						lines: Array.from(
							{
								length: 4,
							},
							(_, index) => {
								const outcome = outputFn(302);
								return lineFn(520 + index, {
									title: `build-${index}`,
									description: `build-${index}`,
									input: [
										{
											type: "materials",
											query: queryFn(399),
											quantity: 1,
										},
									],
									outcome: {
										type: "roll-set",
										sets: [
											{
												...outcome.sets[0],
												available: 3301,
												weight: 1,
												roll: [
													{
														...outcome.sets[0].roll[0],
														chance: 0,
														outcome: [
															...outcome.sets[0].roll[0].outcome,
															...outcome.sets[0].roll[0].outcome,
														],
													},
												],
											},
										],
									},
								});
							},
						).map((line, index) => ({
							...line,
							uid: 530 + index,
							runtimeMs: 0,
							runWhile: 3103,
						})),
					},
				}),
				317: itemFn(317, {
					title: "reference",
					interval: [
						{
							uid: 817,
							intervalMs: 100,
							type: "sequence",
							outcome: [],
						},
					],
				}),
				319: itemFn(319, {
					title: "templateOnly",
				}),
				311: itemFn(311, {
					title: "interactionSource",
					interactions: [
						{
							uid: 4001,
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: 312,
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
													},
												],
											},
										],
									},
								],
							},
						},
					],
				}),
				312: itemFn(312, {
					title: "interactionTarget",
				}),
				316: itemFn(316, {
					title: "receiver",
					interactions: [
						{
							uid: 4002,
							on: "receive" as const,
							selector: {
								type: "item",
								itemUid: 311,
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
														destination: {
															type: "space",
															spaceUid: 203,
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
				}),
			},
			{
				spaces: [
					{
						atmosphereUid: 701,
						mask: [],
						uid: 201,
						title: "T",
						width: 4,
						height: 2,
						board: [],
					},
					{
						atmosphereUid: 701,
						mask: [],
						uid: 202,
						title: "Unused",
						width: 4,
						height: 2,
						board: [
							{
								itemUid: 319,
								x: 0,
								y: 0,
							},
						],
					},
				],
			},
		),
	),
});
