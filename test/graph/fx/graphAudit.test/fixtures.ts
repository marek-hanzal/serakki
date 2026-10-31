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
	ruleSets: [
		...constantConditions.ruleSets,
		{
			uid: "reference-guard",
			title: "Reference guard",
			rules: [
				{
					type: "exists",
					query: queryFn("reference"),
				},
			],
		},
	],
	conditions: [
		...constantConditions.conditions,
		{
			uid: "reference-guard",
			title: "Reference guard",
			ruleSets: [
				{
					ruleSetUid: "reference-guard",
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
					lines: [
						lineFn("grow", {
							outcome: [
								{
									...outputFn("middle")[0],
									disable: "reference-guard",
								},
							],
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
									quantity: {
										min: 1,
										max: 1,
									},
								},
							],
							outcome: outputFn("product"),
						}),
					],
				}),
				material: itemFn("material"),
				product: itemFn("product"),
				reference: itemFn("reference"),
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
				...referenceCatalog,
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
				emptyUnits: itemFn("emptyUnits", {
					units: {
						amount: 1,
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
						enable: true,
						rules: [],
						durationMs: 100,
					},
				}),
				product: itemFn("product"),
				battery: itemFn("battery", {
					units: {
						amount: 3,
					},
				}),
				factory: itemFn("factory", {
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
										quantity: {
											min: 1,
											max: 1,
										},
									},
								],
								outcome: [
									{
										...outcome[0],
										disable: "reference-guard",
										weight: 1,
										roll: [
											{
												...outcome[0].roll[0],
												type: "chance",
												chance: 0,
												outcome: [
													...outcome[0].roll[0].outcome,
													...outcome[0].roll[0].outcome,
												],
											},
										],
									},
								],
							});
						},
					),
				}),
				reference: itemFn("reference", {
					units: {
						amount: 1,
					},
					interval: {
						intervalMs: 100,
					},
				}),
				templateOnly: itemFn("templateOnly"),
				payer: itemFn("payer", {
					units: {
						amount: 3,
					},
					lines: [
						lineFn("pay", {
							input: [
								{
									type: "units" as const,
									query: {
										distance: "self" as const,
										selector: {
											type: "item" as const,
											itemUid: "payer",
										},
									},
									units: {
										from: "self",
										cost: 1,
									},
								},
							],
						}),
					],
				}),
				mergeSource: itemFn("mergeSource", {
					merge: [
						{
							target: {
								type: "item",
								itemUid: "mergeTarget",
							},
							action: "use",
							effect: "keep",
						},
					],
				}),
				mergeTarget: itemFn("mergeTarget"),
				receiver: itemFn("receiver", {
					merge: [
						{
							action: "space",
							space: {
								type: "space",
								spaceUid: "remote",
							},
							effect: "keep",
						},
					],
				}),
			},
			{
				...referenceCatalog,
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
