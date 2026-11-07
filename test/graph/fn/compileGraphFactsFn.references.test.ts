import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { readGraphInfluenceIdFn } from "~/graph/fn/readGraphInfluenceIdFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import {
	adversarialConfigFn,
	configFn,
	expiryLineFn,
	itemFn,
	lineFn,
	outputFn,
	queryFn,
} from "./compileGraphFactsFn.test/fixtures";

it("keeps reusable logic as structural occurrences with independent negation and no operations", () => {
	const config = configFn(
		{
			A: itemFn("A", {
				conditions: [
					{
						uid: "available",
						title: "Available",
						root: {
							type: "group",
							uid: "available" + ":alternatives",
							title: "",
							operator: "or",
							children: [
								{
									type: "group" as const,
									operator: "and" as const,
									uid: "nearby",
									title: "Nearby",
									children: [
										{
											type: "range",
											min: 1,
											query: queryFn("A"),
											not: true,
											hint: "Bring A closer.",
										},
										{
											type: "time",
											min: 600,
											max: 900,
											not: false,
										},
										{
											type: "illumination",
											min: 0,
											max: 3,
										},
										{
											type: "time",
											min: 1320,
											max: 300,
										},
									],
									not: false,
								},
								{
									type: "group" as const,
									operator: "and" as const,
									uid: "nearby:0:1",
									title: "Nearby",
									children: [
										{
											type: "range",
											min: 1,
											query: queryFn("A"),
											not: true,
											hint: "Bring A closer.",
										},
										{
											type: "time",
											min: 600,
											max: 900,
											not: false,
										},
										{
											type: "illumination",
											min: 0,
											max: 3,
										},
										{
											type: "time",
											min: 1320,
											max: 300,
										},
									],
									not: true,
								},
							],
						},
					},
				],
				counters: [
					{
						uid: "capacity",
						title: "Capacity",
						initial: 0,
						max: {
							base: 10,
							influences: [
								{
									uid: "warmth",
									title: "Warmth",
									conditionUid: "available",
									modifier: {
										type: "multiplier",
										multiplier: 0.5,
									},
								},
							],
						},
					},
				],
			}),
			B: itemFn("B", {
				conditions: [
					{
						uid: "available",
						title: "B available",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: "nearby",
							title: "B nearby",
							children: [
								{
									type: "range",
									min: 1,
									query: queryFn("B"),
								},
							],
							not: false,
						},
					},
				],
				counters: [
					{
						uid: "capacity",
						title: "Capacity",
						initial: 0,
						max: {
							base: 10,
							influences: [
								{
									uid: "warmth",
									title: "B warmth",
									conditionUid: "available",
									modifier: {
										type: "multiplier",
										multiplier: 2,
									},
								},
							],
						},
					},
				],
			}),
		},
		{},
	);
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	const logic = facts.edges.filter(
		(edge) =>
			[
				"rule-reference",
				"condition-ruleset",
				"influence-condition",
			].includes(edge.kind) &&
			edge.source[0] === "items" &&
			edge.source[1] === "A",
	);
	expect(
		logic.map(({ from, to, kind, source, annotations }) => ({
			from,
			to,
			kind,
			source,
			not: annotations.not,
		})),
	).toEqual(
		expect.arrayContaining([
			{
				from: readGraphLogicIdFn({
					kind: "ruleset",
					ownerItemUid: "A",
					uid: "nearby",
				}),
				to: "item:A",
				kind: "rule-reference",
				source: [
					"items",
					"A",
					"conditions",
					0,
					"root",
					"children",
					0,
					"children",
					0,
					"query",
					"selector",
					"itemUid",
				],
				not: true,
			},
			{
				from: readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "A",
					uid: "available",
				}),
				to: readGraphLogicIdFn({
					kind: "ruleset",
					ownerItemUid: "A",
					uid: "nearby",
				}),
				kind: "condition-ruleset",
				source: [
					"items",
					"A",
					"conditions",
					0,
					"root",
					"children",
					0,
				],
				not: false,
			},
			{
				from: readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "A",
					uid: "available",
				}),
				to: readGraphLogicIdFn({
					kind: "ruleset",
					ownerItemUid: "A",
					uid: "nearby:0:1",
				}),
				kind: "condition-ruleset",
				source: [
					"items",
					"A",
					"conditions",
					0,
					"root",
					"children",
					1,
				],
				not: true,
			},
			{
				from: readGraphInfluenceIdFn({
					consumer: {
						type: "counter",
						uid: "capacity",
						bound: "max",
					},
					ownerItemUid: "A",
					uid: "warmth",
				}),
				to: readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "A",
					uid: "available",
				}),
				kind: "influence-condition",
				source: [
					"items",
					"A",
					"counters",
					0,
					"max",
					"influences",
					0,
					"conditionUid",
				],
				not: undefined,
			},
		]),
	);
	expect(logic).toHaveLength(6);
	expect(new Set(logic.map((edge) => edge.id)).size).toBe(6);
	expect(facts.nodes).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				id: readGraphLogicIdFn({
					kind: "ruleset",
					ownerItemUid: "A",
					uid: "nearby",
				}),
				title: "Nearby",
			}),
			expect.objectContaining({
				id: readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "A",
					uid: "available",
				}),
				title: "Available",
			}),
			expect.objectContaining({
				id: readGraphInfluenceIdFn({
					consumer: {
						type: "counter",
						uid: "capacity",
						bound: "max",
					},
					ownerItemUid: "A",
					uid: "warmth",
				}),
				title: "Warmth",
			}),
		]),
	);
	expect(compileGraphOperationIndexFn(facts).operations).toHaveLength(0);
	const otherSet = readGraphLogicIdFn({
		kind: "ruleset",
		ownerItemUid: "B",
		uid: "nearby",
	});
	const otherCondition = readGraphLogicIdFn({
		kind: "condition",
		ownerItemUid: "B",
		uid: "available",
	});
	expect(facts.nodes).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				id: otherSet,
				title: "B nearby",
				ownerItemUid: "B",
				localUid: "nearby",
			}),
			expect.objectContaining({
				id: otherCondition,
				title: "B available",
				ownerItemUid: "B",
				localUid: "available",
			}),
		]),
	);
	expect(
		facts.edges.find(({ from, kind }) => from === otherSet && kind === "rule-reference"),
	).toMatchObject({
		to: "item:B",
		source: [
			"items",
			"B",
			"conditions",
			0,
			"root",
			"children",
			0,
			"query",
			"selector",
			"itemUid",
		],
	});
	expect(
		facts.edges.find(
			({ from, kind }) => from === otherCondition && kind === "condition-ruleset",
		),
	).toMatchObject({
		to: otherSet,
	});
});

it("retains independent current and assigned Start space provenance", () => {
	const config = configFn({
		A: itemFn("A"),
	});
	const readFn = () =>
		compileGraphFactsFn(prepareGameConfigFn(config))
			.edges.filter((edge) => edge.kind === "start-space")
			.map(({ to, source, annotations }) => ({
				to,
				source,
				role: annotations.role,
			}));
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	expect(facts.edges).toContainEqual(
		expect.objectContaining({
			from: "space:T",
			to: `atmosphere:${config.spaces![0]!.atmosphereUid}`,
			kind: "space-atmosphere",
			source: [
				"spaces",
				0,
				"atmosphereUid",
			],
		}),
	);
	expect(readFn()).toEqual([
		{
			to: "space:T",
			source: [
				"start",
				"currentSpaceUid",
			],
			role: "current",
		},
		{
			to: "space:T",
			source: [
				"start",
				"initialSpaceUids",
				0,
			],
			role: "assignment",
		},
	]);
	config.start.currentSpaceUid = "remote";
	expect(readFn().map(({ to }) => to)).toEqual([
		"space:remote",
		"space:T",
	]);
	config.start.initialSpaceUids[0] = "room-2";
	expect(readFn().map(({ to }) => to)).toEqual([
		"space:remote",
		"space:room-2",
	]);
});

it("retains Production availability and visibility occurrences and keeps Item queries under their RuleSets", () => {
	const config = adversarialConfigFn();
	config.items.A!.production = {
		maxQueueSize: 1,
		lines: [
			{
				...config.items.A!.production!.lines[0],
				uid: "A-production",
				available: "available",
				runtimeMs: {
					base: 0,
				},
				ui: "default",
				visible: "visible",
			},
		],
	};
	const operationId = JSON.stringify([
		"line-execution",
		JSON.stringify([
			"production",
			"A-production",
		]),
	]);
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	const gates = facts.edges.filter(
		(edge) => edge.kind === "line-condition" && edge.operationId === operationId,
	);
	expect(
		gates.map(({ from, to, source, annotations }) => ({
			from,
			to,
			source,
			field: annotations.conditionField,
		})),
	).toEqual([
		{
			from: "item:A",
			to: readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: "A",
				uid: "available",
			}),
			source: [
				"items",
				"A",
				"production",
				"lines",
				0,
				"available",
			],
			field: "available",
		},
		{
			from: "item:A",
			to: readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: "A",
				uid: "visible",
			}),
			source: [
				"items",
				"A",
				"production",
				"lines",
				0,
				"visible",
			],
			field: "visible",
		},
	]);
	expect(new Set(gates.map(({ id }) => id)).size).toBe(2);
	const rules = facts.edges.filter(
		(edge) =>
			edge.kind === "rule-reference" &&
			edge.source[0] === "items" &&
			edge.source[1] === "A" &&
			edge.source[2] === "conditions" &&
			edge.source[4] === "root",
	);
	expect(
		rules.map(({ from, to, annotations }) => [
			from,
			to,
			annotations.condition?.type,
		]),
	).toEqual([
		[
			readGraphLogicIdFn({
				kind: "ruleset",
				ownerItemUid: "A",
				uid: "available",
			}),
			"item:B",
			"range",
		],
		[
			readGraphLogicIdFn({
				kind: "ruleset",
				ownerItemUid: "A",
				uid: "blocked",
			}),
			"item:B",
			"range",
		],
		[
			readGraphLogicIdFn({
				kind: "ruleset",
				ownerItemUid: "A",
				uid: "blocked",
			}),
			"item:B",
			"range",
		],
		[
			readGraphLogicIdFn({
				kind: "ruleset",
				ownerItemUid: "A",
				uid: "visible",
			}),
			"item:B",
			"range",
		],
		[
			readGraphLogicIdFn({
				kind: "ruleset",
				ownerItemUid: "A",
				uid: "hidden",
			}),
			"item:B",
			"range",
		],
	]);
	expect(rules.every(({ operationId }) => operationId === undefined)).toBe(true);
	expect(
		facts.edges.some((edge) => edge.kind === "rule-reference" && edge.source[2] === "lines"),
	).toBe(false);
	expect(rules[0]?.annotations.condition).toMatchObject({
		min: 0,
		max: 0,
		query: {
			distance: "self",
		},
	});
	expect(rules[4]?.annotations.condition).toMatchObject({
		min: 0,
		max: 3,
		query: {
			distance: "near-close",
		},
	});
	expect(
		facts.edges.filter(
			(edge) => edge.kind === "rule-reference" && edge.source[2] === "lifetime",
		),
	).toHaveLength(0);
	const shared = facts.edges.filter(
		(edge) => edge.kind === "line-condition" && edge.operationId === '["line","A-expiry"]',
	);
	expect(shared).toEqual([]);
	const outcomeGates = facts.edges.filter(
		(edge) =>
			edge.operationId === operationId &&
			(edge.kind === "outcome-set-condition" || edge.kind === "outcome-condition"),
	);
	expect(outcomeGates).toHaveLength(4);
	expect(new Set(outcomeGates.map(({ id }) => id)).size).toBe(4);
	expect(outcomeGates).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				from: "item:A",
				to: readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "A",
					uid: "blocked",
				}),
				kind: "outcome-set-condition",
				source: [
					"items",
					"A",
					"production",
					"lines",
					0,
					"outcome",
					"sets",
					0,
					"available",
				],
				annotations: expect.objectContaining({
					setIndex: 0,
					outcomeConditionField: "available",
				}),
			}),
			expect.objectContaining({
				from: "item:A",
				to: readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "A",
					uid: "blocked",
				}),
				kind: "outcome-condition",
				source: [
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
					"available",
				],
				annotations: expect.objectContaining({
					setIndex: 0,
					rollIndex: 0,
					outcomeIndex: 0,
					outcomeConditionField: "available",
					chance: 0,
				}),
			}),
		]),
	);
	const indexed = compileGraphOperationIndexFn(facts);
	expect(
		indexed.participants.filter(
			({ edgeId, role }) =>
				role === "reference" && outcomeGates.some(({ id }) => id === edgeId),
		),
	).toHaveLength(4);
	expect(
		indexed.outgoing.has(
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: "A",
				uid: "blocked",
			}),
		),
	).toBe(false);
	for (const operation of facts.operations.filter(
		(operation) =>
			operation.kind === "line" &&
			(operation.data.uid === "A-expiry" || operation.execution?.type === "interaction"),
	)) {
		expect(
			facts.edges.filter(
				(edge) =>
					edge.operationId === operation.id &&
					(edge.kind === "outcome-set-condition" || edge.kind === "outcome-condition"),
			),
		).toHaveLength(0);
	}
	const owner = config.items.A;
	if (owner === undefined) throw new Error("Missing graph fixture owner.");
	owner.production!.lines.reverse();
	const reordered = compileGraphFactsFn(prepareGameConfigFn(config)).edges.filter(({ id }) =>
		outcomeGates.some((edge) => edge.id === id),
	);
	expect(reordered.map(({ id }) => id)).toEqual(outcomeGates.map(({ id }) => id));
	expect(
		reordered.every(
			({ source }) =>
				source[2] === "production" && source[4] === 0 && source[5] === "outcome",
		),
	).toBe(true);
});

it("retains unresolved authoring references and self output without importing runtime feasibility", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn(
				{
					A: itemFn("A", {
						production: {
							maxQueueSize: 1,
							lines: [
								expiryLineFn("A-expiry", outputFn("missing")),
								lineFn("L", {
									outcome: outputFn("A"),
								}),
							].map((line) => ({
								...line,
								uid: line.uid,
								runtimeMs: {
									base: 0,
								},
								ui: "default",
							})),
						},
						lifetime: {
							durationMs: 100,
						},
						interval: {
							intervalMs: 100,
						},
						interactions: [
							{
								uid: "interaction:d062b6d6b5e0b2b30f3ea793",
								available: "missing-condition",
								on: "apply" as const,
								selector: {
									type: "item",
									itemUid: "A",
								},
								dragged: [
									{
										uid: "interaction-line:d062b6d6b5e0b2b30f3ea793:dragged",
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
										available: "missing-condition",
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
							uid: "T",
							title: "T",
							width: 4,
							height: 2,
							board: [],
							atmosphereUid: "missing",
							mask: [],
						},
					],
					start: {
						time: 720,
						currentSpaceUid: "room-99",
						initialSpaceUids: [
							"missing",
						],
					},
				},
			),
		),
	);
	expect(facts.nodes.filter((node) => node.missing).map((node) => node.id)).toEqual([
		"atmosphere:missing",
		readGraphLogicIdFn({
			kind: "condition",
			ownerItemUid: "A",
			uid: "missing-condition",
		}),
		"item:missing",
		"space:missing",
		"space:room-99",
	]);
	const interactionGates = facts.edges.filter(({ kind }) => kind === "interaction-condition");
	expect(interactionGates).toHaveLength(2);
	expect(
		interactionGates.every(
			({ source }) => source.join(".") === "items.A.interactions.0.available",
		),
	).toBe(true);
	expect(facts.edges.find(({ kind }) => kind === "line-condition")?.source).toEqual([
		"items",
		"A",
		"interactions",
		0,
		"dragged",
		0,
		"available",
	]);
	expect(facts.edges).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				from: "item:A",
				to: "item:A",
				kind: "line-item-outcome",
			}),
			expect.objectContaining({
				from: "item:A",
				to: "item:A",
				kind: "interaction-selector",
			}),
			expect.objectContaining({
				from: "item:A",
				to: "item:missing",
				kind: "line-item-outcome",
			}),
			expect.objectContaining({
				from: "start",
				to: "space:room-99",
				kind: "start-space",
			}),
		]),
	);
});

it("scopes punctuation-containing identities and keeps line relation identity across reorder", () => {
	const a = 'A:line:["L"]';
	const l = "L:outcome:[0]";
	const influences: InfluenceSchema.Type[] = [
		{
			uid: "wind",
			title: "Wind",
			conditionUid: "condition:daytime",
			modifier: {
				type: "multiplier",
				multiplier: 0.5,
			},
		},
		{
			uid: "rain",
			title: "Rain",
			conditionUid: "condition:daytime",
			modifier: {
				type: "adjustment",
				adjust: 500,
			},
		},
	];
	const config = configFn(
		{
			[a]: itemFn(a),
			B: itemFn("B", {
				reactions: [
					{
						uid: "R",
						title: "Other owner",
						conditionUid: "condition:daytime",
						lines: [
							{
								...lineFn(`B:${l}`, {
									outcome: outputFn(a),
								}),
								weight: 1,
							},
						],
					},
				],
			}),
		},
		{},
	);
	const boundUid = "P";
	config.items[a]!.reactions = [
		{
			uid: "R",
			title: "First reaction",
			conditionUid: "condition:daytime",
			lines: [
				{
					...lineFn(l, {
						outcome: outputFn("B"),
					}),
					weight: 3,
				},
				{
					...lineFn("second", {
						outcome: outputFn("B"),
					}),
					weight: 7,
				},
			],
		},
		{
			uid: "R2",
			title: "Second reaction",
			conditionUid: "condition:nighttime",
			lines: [
				{
					...lineFn(`${l}:R2`, {
						outcome: outputFn("B"),
					}),
					weight: 1,
				},
			],
		},
	];
	const collisionUid = JSON.stringify([
		"production",
		boundUid,
	]);
	config.items[a]!.interval = {
		intervalMs: 100,
		lines: [
			{
				...lineFn(collisionUid, {
					outcome: outputFn("B"),
				}),
				weight: 1,
			},
		],
	};
	config.items[a]!.production = {
		maxQueueSize: 2,
		defaultLineUid: boundUid,
		lines: [
			{
				...lineFn(l, {
					outcome: outputFn("B"),
				}),
				uid: boundUid,
				runtimeMs: {
					base: 1000,
					influences,
				},
				ui: "default",
			},
			{
				...lineFn("second:production:P2", {
					outcome: outputFn("B"),
				}),
				uid: "P2",
				runtimeMs: {
					base: 2000,
					influences: [
						{
							...influences[0],
							modifier: {
								type: "multiplier",
								multiplier: 2,
							},
						},
					],
				},
				ui: "default",
			},
		],
	};
	const boundOperationId = JSON.stringify([
		"line-execution",
		JSON.stringify([
			"production",
			boundUid,
		]),
	]);

	const before = compileGraphFactsFn(prepareGameConfigFn(config));
	expect(
		before.nodes.filter(
			(node) =>
				node.ownerItemUid === a && node.kind === "influence" && node.localUid === "wind",
		),
	).toHaveLength(2);
	const reordered = configFn(
		{
			...config.items,
			[a]: {
				...config.items[a],
				reactions: [
					...config.items[a]!.reactions!,
				]
					.reverse()
					.map((reaction) =>
						reaction.type === "sequence"
							? reaction
							: {
									...reaction,
									lines: [
										...reaction.lines,
									].reverse(),
								},
					),
				production: {
					...config.items[a]!.production!,
					lines: [
						...config.items[a]!.production!.lines,
					]
						.reverse()
						.map((production) => ({
							...production,
							runtimeMs: {
								...production.runtimeMs,
								influences:
									production.runtimeMs.influences === undefined
										? undefined
										: [
												...production.runtimeMs.influences,
											].reverse(),
							},
						})),
				},
			},
		},
		{},
	);
	const after = compileGraphFactsFn(prepareGameConfigFn(reordered));
	const reactionOperationIds = [
		a,
		"B",
	].map((ownerUid) =>
		JSON.stringify([
			"line-execution",
			ownerUid,
			JSON.stringify([
				"reaction",
				"R",
				ownerUid === a ? l : `B:${l}`,
			]),
		]),
	);
	expect(before.operations.filter(({ id }) => reactionOperationIds.includes(id))).toHaveLength(2);
	const trigger = before.edges.find(
		(edge) =>
			edge.kind === "reaction-condition" && edge.operationId === reactionOperationIds[0],
	);
	expect(trigger).toMatchObject({
		to: readGraphLogicIdFn({
			kind: "condition",
			ownerItemUid: a,
			uid: "condition:daytime",
		}),
		source: [
			"items",
			a,
			"reactions",
			0,
			"conditionUid",
		],
	});
	expect(after.edges.find(({ id }) => id === trigger?.id)?.source).toEqual([
		"items",
		a,
		"reactions",
		1,
		"conditionUid",
	]);
	expect(before.operations.find(({ id }) => id === reactionOperationIds[0])).toMatchObject({
		data: {
			uid: l,
		},
		execution: {
			sourceUid: "R",
			type: "reaction",
			conditionUid: "condition:daytime",
			weight: 3,
		},
		executionSource: [
			"items",
			a,
			"reactions",
			0,
			"lines",
			0,
		],
	});
	expect(after.operations.find(({ id }) => id === reactionOperationIds[0])).toMatchObject({
		executionSource: [
			"items",
			a,
			"reactions",
			1,
			"lines",
			1,
		],
		execution: {
			lineUid: l,
			sourceUid: "R",
			weight: 3,
		},
	});
	expect(
		before.operations.filter(
			(operation) =>
				operation.kind === "line" &&
				operation.execution?.type === "reaction" &&
				operation.owner === `item:${a}` &&
				operation.execution.sourceUid === "R",
		),
	).toHaveLength(2);
	expect(
		compileGraphOperationIndexFn(before).participants.filter(
			({ edgeId }) => edgeId === trigger?.id,
		),
	).toMatchObject([
		{
			role: "reference",
			nodeId: trigger?.to,
		},
	]);
	expect(
		compileGraphOperationIndexFn(before).operations.find(
			({ operation }) => operation.id === reactionOperationIds[0],
		)?.sources,
	).toEqual([
		{
			node: `item:${a}`,
			role: "owner",
		},
	]);
	expect(
		after.nodes.filter(({ ownerItemUid }) => ownerItemUid === a).map(({ id }) => id),
	).toEqual(before.nodes.filter(({ ownerItemUid }) => ownerItemUid === a).map(({ id }) => id));
	expect(
		after.nodes.find(
			({ id }) =>
				id ===
				readGraphInfluenceIdFn({
					consumer: {
						type: "production",
						uid: boundUid,
					},
					ownerItemUid: a,
					uid: "wind",
				}),
		)?.source,
	).toEqual([
		"items",
		a,
		"production",
		"lines",
		1,
		"runtimeMs",
		"influences",
		1,
	]);
	expect(new Set(before.operations.map((operation) => operation.id)).size).toBe(
		before.operations.length,
	);
	expect(before.operations.find(({ id }) => id === boundOperationId)).toMatchObject({
		kind: "line",
		data: {
			uid: boundUid,
		},
		execution: {
			sourceUid: boundUid,
		},
	});
	expect(
		before.operations.find(
			({ id }) =>
				id ===
				JSON.stringify([
					"line-execution",
					JSON.stringify([
						"interval",
						collisionUid,
					]),
				]),
		),
	).toMatchObject({
		kind: "line",
		data: {
			uid: collisionUid,
		},
	});

	expect(new Set(before.edges.map((edge) => edge.id)).size).toBe(before.edges.length);
	expect(after.edges.map((edge) => edge.id).sort()).toEqual(
		before.edges.map((edge) => edge.id).sort(),
	);
	const original = before.edges.find(
		(edge) => edge.kind === "line-item-outcome" && edge.operationId === reactionOperationIds[0],
	)!;
	expect(after.edges.find((edge) => edge.id === original.id)?.source).toEqual([
		"items",
		a,
		"reactions",
		1,
		"lines",
		1,
		"outcome",
		"sets",
		0,
		"roll",
		0,
		"outcome",
		0,
		"itemUid",
	]);
	const influence = before.edges.find(
		(edge) =>
			edge.kind === "line-influence" &&
			edge.operationId === boundOperationId &&
			edge.annotations.influenceIndex === 1,
	);
	expect(influence).toMatchObject({
		from: `item:${a}`,
		to: readGraphInfluenceIdFn({
			consumer: {
				type: "production",
				uid: boundUid,
			},
			ownerItemUid: a,
			uid: "rain",
		}),
		source: [
			"items",
			a,
			"production",
			"lines",
			0,
			"runtimeMs",
			"influences",
			1,
		],
	});
	expect(
		after.edges.find(
			(edge) =>
				edge.kind === "line-influence" &&
				edge.to === influence?.to &&
				edge.operationId === influence?.operationId,
		),
	).toMatchObject({
		source: [
			"items",
			a,
			"production",
			"lines",
			1,
			"runtimeMs",
			"influences",
			0,
		],
	});
	expect(
		compileGraphOperationIndexFn(before).participants.filter(
			(entry) => entry.edgeId === influence?.id,
		),
	).toMatchObject([
		{
			nodeId: readGraphInfluenceIdFn({
				consumer: {
					type: "production",
					uid: boundUid,
				},
				ownerItemUid: a,
				uid: "rain",
			}),
			role: "reference",
		},
	]);
});

it("changing one selector retargets only its occurrence and leaves the earlier snapshot intact", () => {
	const config = configFn({
		A: itemFn("A", {
			production: {
				maxQueueSize: 1,
				lines: [
					lineFn("L", {
						input: [
							{
								type: "materials",
								query: queryFn("B"),
								quantity: 1,
							},
						],
						outcome: outputFn("B"),
					}),
				].map((line) => ({
					...line,
					uid: line.uid,
					runtimeMs: {
						base: 0,
					},
					ui: "default",
				})),
			},
		}),
		B: itemFn("B"),
		C: itemFn("C"),
	});
	const before = compileGraphFactsFn(prepareGameConfigFn(config));
	const edited = structuredClone(config);
	const input = edited.items.A!.production!.lines[0].input[0];
	if (input?.type !== "materials") throw new Error("Expected the material input fixture.");
	input.query.selector = {
		type: "item",
		itemUid: "C",
	};
	const after = compileGraphFactsFn(prepareGameConfigFn(edited));
	const changed = before.edges.filter(
		(edge) =>
			JSON.stringify(edge) !==
			JSON.stringify(after.edges.find((other) => other.id === edge.id)),
	);
	expect(changed).toHaveLength(1);
	expect(changed[0]).toMatchObject({
		kind: "line-material",
		from: "item:B",
		to: "item:A",
	});
	expect(after.edges.find((edge) => edge.id === changed[0]!.id)).toMatchObject({
		from: "item:C",
		to: "item:A",
	});
	expect(
		before.edges.find((edge) => edge.kind === "line-material")?.annotations.input,
	).toMatchObject({
		query: {
			selector: {
				itemUid: "B",
			},
		},
	});
});
