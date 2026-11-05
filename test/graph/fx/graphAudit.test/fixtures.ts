import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { constantConditions } from "~test/condition/support/constantConditions";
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
		...constantConditions.conditions,
		{
			uid: "reference-guard",
			title: "Reference guard",
			ruleSets: [
				{
					uid: "reference-guard",
					title: "Reference guard",
					rules: [
						{
							type: "range",
							min: 1,
							query: queryFn("reference"),
						},
					],
					not: false,
				},
			],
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
					lines: [
						lineFn("grow", {
							outcome: {
								type: "roll-set",
								sets: [
									{
										...outputFn("middle").sets[0],
										disable: "reference-guard",
									},
								],
							},
						}),
					],
				}),
				middle: itemFn("middle", {
					lines: [
						lineFn("finish", {
							outcome: outputFn("finished"),
						}),
					],
				}),
				finished: itemFn("finished"),
				factory: itemFn("factory", {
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
					],
				}),
				material: itemFn("material"),
				product: itemFn("product"),
				reference: itemFn("reference", {
					artwork: {
						scale: 0.8,
						materialUid: "art",
						alternatives: [
							{
								conditionUid: "condition:always",
								materialUid: "art",
							},
						],
					},
				}),
				forgotten: itemFn("forgotten"),
				forgottenOther: itemFn("forgottenOther"),
				templateOnly: itemFn("templateOnly"),
				cycleA: itemFn("cycleA", {
					lines: [
						lineFn("cycle-a", {
							outcome: outputFn("cycleB"),
						}),
					],
				}),
				cycleB: itemFn("cycleB", {
					lines: [
						lineFn("cycle-b", {
							outcome: outputFn("cycleA"),
						}),
					],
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
					lines: [
						lineFn("empty"),
					],
				}),
				activeClock: itemFn("activeClock", {
					lines: [
						expiryLineFn("activeClock-expiry", outputFn("product")),
					],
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
					lines: Array.from(
						{
							length: 4,
						},
						(_, index) => {
							const outcome = outputFn("battery");
							return lineFn(`build-${index}`, {
								enable: "condition:never",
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
											disable: "reference-guard",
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
					),
				}),
				reference: itemFn("reference", {
					interval: {
						intervalMs: 100,
					},
				}),
				templateOnly: itemFn("templateOnly"),
				interactionSource: itemFn("interactionSource", {
					lines: [
						{
							uid: "interaction-line:6f94c3f46e9cf1747a900628:dragged",
							title: "dragged Apply/Receive",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										enable: "condition:always",
										disable: "condition:never",
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "item",
														subject: "self",
														placement: "drop",
														enable: "condition:always",
														disable: "condition:never",
													},
												],
											},
										],
									},
								],
							},
						},
					],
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
									lineUid: "interaction-line:6f94c3f46e9cf1747a900628:dragged",
									weight: 1,
								},
							],
						},
					],
				}),
				interactionTarget: itemFn("interactionTarget"),
				receiver: itemFn("receiver", {
					lines: [
						{
							uid: "interaction-line:d4255aaced5772b59784e2ce:dragged",
							title: "dragged Apply/Receive",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										enable: "condition:always",
										disable: "condition:never",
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
														enable: "condition:always",
														disable: "condition:never",
													},
												],
											},
										],
									},
								],
							},
						},
					],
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
									lineUid: "interaction-line:d4255aaced5772b59784e2ce:dragged",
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
