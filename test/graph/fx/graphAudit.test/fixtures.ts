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
		...timeConditions.conditions,
		{
			uid: "reference-guard",
			title: "Reference guard",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: "reference-guard",
				title: "Reference guard",
				children: [
					{
						type: "range",
						min: 1,
						query: queryFn("reference"),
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
				root: itemFn("root", {
					...referenceCatalog,
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("grow", {
								outcome: {
									type: "roll-set",
									sets: [
										{
											...outputFn("middle").sets[0],
											available: "reference-guard",
										},
									],
								},
							}),
						].map((line) => ({
							uid: line.uid,
							line,
							runtimeMs: 0,
							default: false,
							ui: "default",
						})),
					},
				}),
				middle: itemFn("middle", {
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("finish", {
								outcome: outputFn("finished"),
							}),
						].map((line) => ({
							uid: line.uid,
							line,
							runtimeMs: 0,
							default: false,
							ui: "default",
						})),
					},
				}),
				finished: itemFn("finished"),
				factory: itemFn("factory", {
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("build", {
								input: [
									{
										type: "materials",
										mode: "consume",
										query: queryFn("material"),
										quantity: 1,
									},
								],
								outcome: outputFn("product"),
							}),
						].map((line) => ({
							uid: line.uid,
							line,
							runtimeMs: 0,
							default: false,
							ui: "default",
						})),
					},
				}),
				material: itemFn("material"),
				product: itemFn("product"),
				reference: itemFn("reference", {
					artwork: {
						scale: 0.8,
						materialUid: "art",
						alternatives: [
							{
								conditionUid: "condition:daytime",
								materialUid: "art",
							},
						],
					},
				}),
				forgotten: itemFn("forgotten"),
				forgottenOther: itemFn("forgottenOther"),
				templateOnly: itemFn("templateOnly"),
				cycleA: itemFn("cycleA", {
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("cycle-a", {
								outcome: outputFn("cycleB"),
							}),
						].map((line) => ({
							uid: line.uid,
							line,
							runtimeMs: 0,
							default: false,
							ui: "default",
						})),
					},
				}),
				cycleB: itemFn("cycleB", {
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("cycle-b", {
								outcome: outputFn("cycleA"),
							}),
						].map((line) => ({
							uid: line.uid,
							line,
							runtimeMs: 0,
							default: false,
							ui: "default",
						})),
					},
				}),
			},
			{
				spaces: [
					{
						atmosphereUid: "atmosphere:default",
						mask: [],
						uid: "T",
						title: "Initial",
						width: 4,
						height: 2,
						board: [
							{
								itemUid: "root",
								x: 0,
								y: 0,
							},
							{
								itemUid: "factory",
								x: 1,
								y: 0,
							},
						],
					},
					{
						atmosphereUid: "atmosphere:default",
						mask: [],
						uid: "Unused",
						title: "Unused",
						width: 4,
						height: 2,
						board: [
							{
								itemUid: "templateOnly",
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
				emptyClock: itemFn("emptyClock", {
					interval: {
						intervalMs: 100,
					},
				}),
				emptyLifetime: itemFn("emptyLifetime", {
					lifetime: {
						durationMs: 100,
					},
				}),
				emptyLine: itemFn("emptyLine", {
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("empty"),
						].map((line) => ({
							uid: line.uid,
							line,
							runtimeMs: 0,
							default: false,
							ui: "default",
						})),
					},
				}),
				activeClock: itemFn("activeClock", {
					production: {
						maxQueueSize: 1,
						lines: [
							expiryLineFn("activeClock-expiry", outputFn("product")),
						].map((line) => ({
							uid: line.uid,
							line,
							runtimeMs: 0,
							default: false,
							ui: "default",
						})),
					},
					lifetime: {
						durationMs: 100,
					},
				}),
				product: itemFn("product"),
				battery: itemFn("battery", {
					interval: {
						intervalMs: 100,
					},
				}),
				factory: itemFn("factory", {
					...referenceCatalog,
					production: {
						lines: Array.from(
							{
								length: 4,
							},
							(_, index) => {
								const outcome = outputFn("battery");
								return lineFn(`build-${index}`, {
									input: [
										{
											type: "materials",
											query: queryFn("missing"),
											quantity: 1,
										},
									],
									outcome: {
										type: "roll-set",
										sets: [
											{
												...outcome.sets[0],
												available: "reference-guard",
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
							uid: `build-use-${index}`,
							line,
							runtimeMs: 0,
							available: "condition:nighttime",
						})),
					},
				}),
				reference: itemFn("reference", {
					interval: {
						intervalMs: 100,
					},
				}),
				templateOnly: itemFn("templateOnly"),
				interactionSource: itemFn("interactionSource", {
					interactions: [
						{
							uid: "interaction:6f94c3f46e9cf1747a900628",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "interactionTarget",
							},
							dragged: [
								{
									line: {
										uid: "interaction-line:6f94c3f46e9cf1747a900628:dragged",
										title: "dragged Apply/Receive",
										input: [],
										outcome: {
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
									weight: 1,
								},
							],
						},
					],
				}),
				interactionTarget: itemFn("interactionTarget"),
				receiver: itemFn("receiver", {
					interactions: [
						{
							uid: "interaction:d4255aaced5772b59784e2ce",
							on: "receive" as const,
							selector: {
								type: "item",
								itemUid: "interactionSource",
							},
							dragged: [
								{
									line: {
										uid: "interaction-line:d4255aaced5772b59784e2ce:dragged",
										title: "dragged Apply/Receive",
										input: [],
										outcome: {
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
																		spaceUid: "remote",
																	},
																},
															],
														},
													],
												},
											],
										},
									},
									weight: 1,
								},
							],
						},
					],
				}),
			},
			{
				spaces: [
					{
						atmosphereUid: "atmosphere:default",
						mask: [],
						uid: "T",
						title: "T",
						width: 4,
						height: 2,
						board: [],
					},
					{
						atmosphereUid: "atmosphere:default",
						mask: [],
						uid: "Unused",
						title: "Unused",
						width: 4,
						height: 2,
						board: [
							{
								itemUid: "templateOnly",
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
