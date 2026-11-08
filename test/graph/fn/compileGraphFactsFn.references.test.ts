import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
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
						max: 10,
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
						max: 10,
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
		]),
	);
	expect(logic).toHaveLength(5);
	expect(new Set(logic.map((edge) => edge.id)).size).toBe(5);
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
				id: readGraphLogicIdFn({
					kind: "counter",
					ownerItemUid: "A",
					uid: "capacity",
				}),
				title: "Capacity",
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

it("retains distinct Production admission, continuation and visibility occurrences and keeps Item queries under their RuleSets", () => {
	const config = adversarialConfigFn();
	config.items.A!.production = {
		lines: [
			{
				...config.items.A!.production!.lines[0],
				uid: "A-production",
				available: "available",
				runWhile: "available",
				runtimeMs: 0,
				ui: "default",
				visible: "visible",
			},
		],
	};
	const operationId = JSON.stringify([
		"production",
		"A-production",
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
				uid: "available",
			}),
			source: [
				"items",
				"A",
				"production",
				"lines",
				0,
				"runWhile",
			],
			field: "runWhile",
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
	expect(new Set(gates.map(({ id }) => id)).size).toBe(3);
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
					A: itemFn("A", {
						production: {
							lines: [
								expiryLineFn("A-expiry", outputFn("missing")),
								lineFn("L", {
									outcome: outputFn("A"),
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
								uid: "interval",
								intervalMs: 100,
								type: "sequence",
								outcome: [],
							},
							{
								uid: "phase",
								intervalMs: 100,
								type: "sequence",
								outcome: [],
							},
						],
						interactions: [
							{
								uid: "interaction:d062b6d6b5e0b2b30f3ea793",
								available: "missing-condition",
								on: "apply" as const,
								selector: {
									type: "item",
									itemUid: "A",
								},
								dragged: {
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
									available: "missing-condition",
								},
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
	expect(facts.edges.find(({ kind }) => kind === "outcome-set-condition")?.source).toEqual([
		"items",
		"A",
		"interactions",
		0,
		"dragged",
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

it("scopes punctuation-containing identities and keeps Line and Interval relations across reorder", () => {
	const ownerUid = 'A:line:["L"]';
	const source = configFn(
		{
			[ownerUid]: itemFn(ownerUid, {
				interval: [
					{
						uid: "pulse",
						intervalMs: 1000,
						available: "condition:daytime",
						...OutcomePlanSchema.parse(outputFn("B")),
					},
					{
						uid: "second",
						intervalMs: 2000,
						...OutcomePlanSchema.parse(outputFn("B")),
					},
				],
				production: {
					lines: [
						lineFn("L:outcome:[0]", {
							outcome: outputFn("B"),
						}),
						lineFn("other", {
							outcome: outputFn("B"),
						}),
					],
				},
			}),
			B: itemFn("B", {
				interval: [
					{
						uid: "pulse",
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
		"pulse",
	]);
	expect(
		before.operations.filter(({ kind, data }) => kind === "interval" && data.uid === "pulse"),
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
		A: itemFn("A", {
			production: {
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
					runtimeMs: 0,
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
