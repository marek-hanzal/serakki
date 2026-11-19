import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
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
			101: itemFn(101, {
				title: "A",
				conditions: [
					{
						uid: 2001,
						title: "Available",
						root: {
							type: "group",
							uid: 3101,
							title: "",
							operator: "or",
							children: [
								{
									type: "group" as const,
									operator: "and" as const,
									uid: 3104,
									title: "Nearby",
									children: [
										{
											type: "range",
											min: 1,
											query: queryFn(101),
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
									uid: 3105,
									title: "Nearby",
									children: [
										{
											type: "range",
											min: 1,
											query: queryFn(101),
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
						uid: 5001,
						initial: 0,
						max: 10,
					},
				],
			}),
			102: itemFn(102, {
				title: "B",
				conditions: [
					{
						uid: 2501,
						title: "B available",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: 3501,
							title: "B nearby",
							children: [
								{
									type: "range",
									min: 1,
									query: queryFn(102),
								},
							],
							not: false,
						},
					},
				],
				counters: [
					{
						uid: 5001,
						initial: 0,
						max: 10,
					},
				],
			}),
		},
		{},
	);
	config.counters = [
		{
			uid: 5001,
			title: "Capacity",
		},
	];
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	const logic = facts.edges.filter(
		(edge) =>
			[
				"rule-reference",
				"condition-ruleset",
			].includes(edge.kind) &&
			edge.source[0] === "items" &&
			edge.source[1] === 101,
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
					ownerItemUid: 101,
					uid: 3104,
				}),
				to: "item:101",
				kind: "rule-reference",
				source: [
					"items",
					101,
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
					ownerItemUid: 101,
					uid: 2001,
				}),
				to: readGraphLogicIdFn({
					kind: "ruleset",
					ownerItemUid: 101,
					uid: 3104,
				}),
				kind: "condition-ruleset",
				source: [
					"items",
					101,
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
					ownerItemUid: 101,
					uid: 2001,
				}),
				to: readGraphLogicIdFn({
					kind: "ruleset",
					ownerItemUid: 101,
					uid: 3105,
				}),
				kind: "condition-ruleset",
				source: [
					"items",
					101,
					"conditions",
					0,
					"root",
					"children",
					1,
				],
				not: true,
			},
		]),
	);
	expect(logic).toHaveLength(5);
	expect(new Set(logic.map((edge) => edge.id)).size).toBe(5);
	expect(facts.nodes).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				id: readGraphLogicIdFn({
					kind: "ruleset",
					ownerItemUid: 101,
					uid: 3104,
				}),
				title: "Nearby",
			}),
			expect.objectContaining({
				id: readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: 101,
					uid: 2001,
				}),
				title: "Available",
			}),
			expect.objectContaining({
				id: "counter:5001",
				title: "Capacity",
			}),
		]),
	);
	expect(compileGraphOperationIndexFn(facts).operations).toHaveLength(0);
	const otherSet = readGraphLogicIdFn({
		kind: "ruleset",
		ownerItemUid: 102,
		uid: 3501,
	});
	const otherCondition = readGraphLogicIdFn({
		kind: "condition",
		ownerItemUid: 102,
		uid: 2501,
	});
	expect(facts.nodes).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				id: otherSet,
				title: "B nearby",
				ownerItemUid: 102,
				localUid: 3501,
			}),
			expect.objectContaining({
				id: otherCondition,
				title: "B available",
				ownerItemUid: 102,
				localUid: 2501,
			}),
		]),
	);
	expect(
		facts.edges.find(({ from, kind }) => from === otherSet && kind === "rule-reference"),
	).toMatchObject({
		to: "item:102",
		source: [
			"items",
			102,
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
		101: itemFn(101, {
			title: "A",
		}),
	});
	config.counters = [
		{
			uid: 5001,
			title: "Capacity",
		},
	];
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
			from: "space:201",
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
			to: "space:201",
			source: [
				"start",
				"currentSpaceUid",
			],
			role: "current",
		},
		{
			to: "space:201",
			source: [
				"start",
				"initialSpaceUids",
				0,
			],
			role: "assignment",
		},
	]);
	config.start.currentSpaceUid = 206;
	expect(readFn().map(({ to }) => to)).toEqual([
		"space:206",
		"space:201",
	]);
	config.start.initialSpaceUids[0] = 208;
	expect(readFn().map(({ to }) => to)).toEqual([
		"space:206",
		"space:208",
	]);
});

it("retains distinct Production admission, continuation and visibility occurrences and keeps Item queries under their RuleSets", () => {
	const config = adversarialConfigFn();
	config.counters = [
		{
			uid: 5001,
			title: "Capacity",
		},
	];
	config.items[101]!.production = {
		lines: [
			{
				...config.items[101]!.production!.lines[0],
				uid: 503,
				available: 2001,
				runWhile: 2001,
				runtimeMs: 0,
				ui: "default",
				visible: 2019,
			},
		],
	};
	const operationId = JSON.stringify([
		"production",
		503,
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
			from: "item:101",
			to: readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: 101,
				uid: 2001,
			}),
			source: [
				"items",
				101,
				"production",
				"lines",
				0,
				"available",
			],
			field: "available",
		},
		{
			from: "item:101",
			to: readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: 101,
				uid: 2001,
			}),
			source: [
				"items",
				101,
				"production",
				"lines",
				0,
				"runWhile",
			],
			field: "runWhile",
		},
		{
			from: "item:101",
			to: readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: 101,
				uid: 2019,
			}),
			source: [
				"items",
				101,
				"production",
				"lines",
				0,
				"visible",
			],
			field: "visible",
		},
	]);
	expect(new Set(gates.map(({ id }) => id)).size).toBe(3);
	const rules = facts.edges.filter(
		(edge) =>
			edge.kind === "rule-reference" &&
			edge.source[0] === "items" &&
			edge.source[1] === 101 &&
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
				ownerItemUid: 101,
				uid: 3001,
			}),
			"item:102",
			"range",
		],
		[
			readGraphLogicIdFn({
				kind: "ruleset",
				ownerItemUid: 101,
				uid: 3002,
			}),
			"item:102",
			"range",
		],
		[
			readGraphLogicIdFn({
				kind: "ruleset",
				ownerItemUid: 101,
				uid: 3002,
			}),
			"item:102",
			"range",
		],
		[
			readGraphLogicIdFn({
				kind: "ruleset",
				ownerItemUid: 101,
				uid: 3019,
			}),
			"item:102",
			"range",
		],
		[
			readGraphLogicIdFn({
				kind: "ruleset",
				ownerItemUid: 101,
				uid: 3011,
			}),
			"item:102",
			"range",
		],
	]);
	expect(rules.every(({ operationId }) => operationId === undefined)).toBe(true);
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
			(edge) => edge.kind === "rule-reference" && edge.source[2] === "interval",
		),
	).toHaveLength(0);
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
				from: "item:101",
				to: readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: 101,
					uid: 2002,
				}),
				kind: "outcome-set-condition",
				source: [
					"items",
					101,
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
				from: "item:101",
				to: readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: 101,
					uid: 2002,
				}),
				kind: "outcome-condition",
				source: [
					"items",
					101,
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
				ownerItemUid: 101,
				uid: 2002,
			}),
		),
	).toBe(false);
	for (const operation of facts.operations.filter(
		(operation) => operation.kind === "interaction-branch",
	)) {
		expect(
			facts.edges.filter(
				(edge) =>
					edge.operationId === operation.id &&
					(edge.kind === "outcome-set-condition" || edge.kind === "outcome-condition"),
			),
		).toHaveLength(0);
	}
});

it("retains unresolved authoring references and self output without importing runtime feasibility", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn(
				{
					101: itemFn(101, {
						title: "A",
						production: {
							lines: [
								expiryLineFn(502, outputFn(114)),
								lineFn(507, {
									title: "L",
									description: "L",
									outcome: outputFn(101),
								}),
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
							{
								uid: 802,
								intervalMs: 100,
								type: "sequence",
								outcome: [],
							},
						],
						interactions: [
							{
								uid: 4008,
								on: "apply" as const,
								selector: {
									type: "item",
									itemUid: 101,
								},
								dragged: {
									available: 2015,
									...{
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
							},
						],
					}),
				},
				{
					spaces: [
						{
							uid: 201,
							title: "T",
							width: 4,
							height: 2,
							board: [],
							atmosphereUid: 702,
							mask: [],
						},
					],
					start: {
						time: 720,
						currentSpaceUid: 212,
						initialSpaceUids: [
							205,
							212,
						],
					},
				},
			),
		),
	);
	expect(facts.nodes.filter((node) => node.missing).map((node) => node.id)).toEqual([
		"atmosphere:702",
		readGraphLogicIdFn({
			kind: "condition",
			ownerItemUid: 101,
			uid: 2015,
		}),
		"item:114",
		"space:205",
		"space:212",
	]);
	expect(facts.edges.find(({ kind }) => kind === "outcome-set-condition")?.source).toEqual([
		"items",
		101,
		"interactions",
		0,
		"dragged",
		"available",
	]);
	expect(facts.edges).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				from: "item:101",
				to: "item:101",
				kind: "line-item-outcome",
			}),
			expect.objectContaining({
				from: "item:101",
				to: "item:101",
				kind: "interaction-selector",
			}),
			expect.objectContaining({
				from: "item:101",
				to: "item:114",
				kind: "line-item-outcome",
			}),
			expect.objectContaining({
				from: "start",
				to: "space:212",
				kind: "start-space",
			}),
		]),
	);
});

it("scopes punctuation-containing identities and keeps Line and Interval relations across reorder", () => {
	const ownerUid = 151;
	const source = configFn(
		{
			[ownerUid]: itemFn(ownerUid, {
				title: 'A:line:["L"]',
				interval: [
					{
						uid: 803,
						intervalMs: 1000,
						available: 100604,
						...OutcomePlanSchema.parse(outputFn(102)),
					},
					{
						uid: 804,
						intervalMs: 2000,
						...OutcomePlanSchema.parse(outputFn(102)),
					},
				],
				production: {
					lines: [
						lineFn(508, {
							title: "L:outcome:[0]",
							description: "L:outcome:[0]",
							outcome: outputFn(102),
						}),
						lineFn(520, {
							title: "other",
							description: "other",
							outcome: outputFn(102),
						}),
					],
				},
			}),
			102: itemFn(102, {
				title: "B",
				interval: [
					{
						uid: 823,
						intervalMs: 1000,
						...OutcomePlanSchema.parse(outputFn(ownerUid)),
					},
				],
			}),
		},
		{},
	);
	const before = compileGraphFactsFn(prepareGameConfigFn(source));
	const authoredOwner = source.items[ownerUid]!;
	const after = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn(
				{
					...source.items,
					[ownerUid]: {
						...authoredOwner,
						interval: [
							...authoredOwner.interval!,
						].reverse(),
						production: {
							...authoredOwner.production!,
							lines: [
								...authoredOwner.production!.lines,
							].reverse(),
						},
					},
				},
				{},
			),
		),
	);
	const operationId = JSON.stringify([
		`item:${ownerUid}`,
		"interval",
		803,
	]);
	expect(
		before.operations.filter(
			({ kind, data }) => kind === "interval" && (data.uid === 803 || data.uid === 823),
		),
	).toHaveLength(2);
	expect(before.operations.find(({ id }) => id === operationId)?.source).toEqual([
		"items",
		ownerUid,
		"interval",
		0,
	]);
	expect(after.operations.find(({ id }) => id === operationId)?.source).toEqual([
		"items",
		ownerUid,
		"interval",
		1,
	]);
	expect(new Set(before.operations.map(({ id }) => id)).size).toBe(before.operations.length);
	expect(new Set(before.edges.map(({ id }) => id)).size).toBe(before.edges.length);
	expect(after.edges.map(({ id }) => id).sort()).toEqual(before.edges.map(({ id }) => id).sort());
	const gate = before.edges.find(
		({ kind, operationId: id }) => kind === "outcome-set-condition" && id === operationId,
	);
	expect(gate).toMatchObject({
		source: [
			"items",
			ownerUid,
			"interval",
			0,
			"available",
		],
	});
	expect(
		compileGraphOperationIndexFn(before).participants.filter(
			({ edgeId }) => edgeId === gate?.id,
		),
	).toMatchObject([
		{
			role: "reference",
			nodeId: gate?.to,
		},
	]);
	expect(
		compileGraphOperationIndexFn(before).operations.find(
			({ operation }) => operation.id === operationId,
		)?.sources,
	).toEqual([
		{
			node: `item:${ownerUid}`,
			role: "owner",
		},
	]);
	const output = before.edges.find(
		({ kind, operationId: id }) => kind === "interval-item-outcome" && id === operationId,
	)!;
	expect(after.edges.find(({ id }) => id === output.id)?.source).toEqual([
		"items",
		ownerUid,
		"interval",
		1,
		"sets",
		0,
		"roll",
		0,
		"outcome",
		0,
		"itemUid",
	]);
});

it("changing one selector retargets only its occurrence and leaves the earlier snapshot intact", () => {
	const config = configFn({
		101: itemFn(101, {
			title: "A",
			production: {
				lines: [
					lineFn(507, {
						title: "L",
						description: "L",
						input: [
							{
								type: "materials",
								query: queryFn(102),
								quantity: 1,
							},
						],
						outcome: outputFn(102),
					}),
				].map((line) => ({
					...line,
					uid: line.uid,
					runtimeMs: 0,
					ui: "default",
				})),
			},
		}),
		102: itemFn(102, {
			title: "B",
		}),
		103: itemFn(103, {
			title: "C",
		}),
	});
	config.counters = [
		{
			uid: 5001,
			title: "Capacity",
		},
	];
	const before = compileGraphFactsFn(prepareGameConfigFn(config));
	const edited = structuredClone(config);
	const input = edited.items[101]!.production!.lines[0].input[0];
	if (input?.type !== "materials") throw new Error("Expected the material input fixture.");
	input.query.selector = {
		type: "item",
		itemUid: 103,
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
		from: "item:102",
		to: "item:101",
	});
	expect(after.edges.find((edge) => edge.id === changed[0]!.id)).toMatchObject({
		from: "item:103",
		to: "item:101",
	});
	expect(
		before.edges.find((edge) => edge.kind === "line-material")?.annotations.input,
	).toMatchObject({
		query: {
			selector: {
				itemUid: 102,
			},
		},
	});
});
