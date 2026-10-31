import { constantProductionConditions } from "~test/condition/support/constantConditions";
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
			A: itemFn("A"),
		},
		{
			ruleSets: [
				{
					uid: "nearby",
					title: "Nearby",
					rules: [
						{
							type: "exists",
							query: queryFn("A"),
							not: true,
							hintFalse: "Bring A closer.",
						},
						{
							type: "constant",
							value: true,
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
				},
			],
			conditions: [
				{
					uid: "available",
					title: "Available",
					ruleSets: [
						{
							ruleSetUid: "nearby",
							not: false,
						},
						{
							ruleSetUid: "nearby",
							not: true,
						},
					],
				},
			],
			influences: [
				{
					uid: "warmth",
					title: "Warmth",
					conditionUid: "available",
					modifier: {
						type: "duration-multiplier",
						multiplier: 0.5,
					},
				},
			],
		},
	);
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	const logic = facts.edges.filter((edge) =>
		[
			"ruleSets",
			"conditions",
			"influences",
		].includes(String(edge.source[0])),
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
				from: "ruleset:nearby",
				to: "item:A",
				kind: "rule-reference",
				source: [
					"ruleSets",
					0,
					"rules",
					0,
					"query",
					"selector",
					"itemUid",
				],
				not: true,
			},
			{
				from: "condition:available",
				to: "ruleset:nearby",
				kind: "condition-ruleset",
				source: [
					"conditions",
					0,
					"ruleSets",
					0,
					"ruleSetUid",
				],
				not: false,
			},
			{
				from: "condition:available",
				to: "ruleset:nearby",
				kind: "condition-ruleset",
				source: [
					"conditions",
					0,
					"ruleSets",
					1,
					"ruleSetUid",
				],
				not: true,
			},
			{
				from: "influence:warmth",
				to: "condition:available",
				kind: "influence-condition",
				source: [
					"influences",
					0,
					"conditionUid",
				],
				not: undefined,
			},
		]),
	);
	expect(logic).toHaveLength(4);
	expect(new Set(logic.map((edge) => edge.id)).size).toBe(4);
	expect(facts.nodes).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				id: "ruleset:nearby",
				title: "Nearby",
			}),
			expect.objectContaining({
				id: "condition:available",
				title: "Available",
			}),
			expect.objectContaining({
				id: "influence:warmth",
				title: "Warmth",
			}),
		]),
	);
	expect(compileGraphOperationIndexFn(facts).operations).toHaveLength(0);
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

it("retains Line availability and Production visibility occurrences and keeps Item queries under their RuleSets", () => {
	const config = adversarialConfigFn();
	config.items.A!.production = {
		maxQueueSize: 1,
		lines: [
			{
				uid: "A-production",
				lineUid: "A-L",
				runtimeMs: 0,
				default: false,
				ui: "default",
				show: "visible",
				hide: "hidden",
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
			to: "condition:blocked",
			source: [
				"items",
				"A",
				"lines",
				0,
				"disable",
			],
			field: "disable",
		},
		{
			from: "item:A",
			to: "condition:available",
			source: [
				"items",
				"A",
				"lines",
				0,
				"enable",
			],
			field: "enable",
		},
		{
			from: "item:A",
			to: "condition:hidden",
			source: [
				"items",
				"A",
				"production",
				"lines",
				0,
				"hide",
			],
			field: "hide",
		},
		{
			from: "item:A",
			to: "condition:visible",
			source: [
				"items",
				"A",
				"production",
				"lines",
				0,
				"show",
			],
			field: "show",
		},
	]);
	expect(new Set(gates.map(({ id }) => id)).size).toBe(4);
	const rules = facts.edges.filter(
		(edge) => edge.kind === "rule-reference" && edge.source[0] === "ruleSets",
	);
	expect(
		rules.map(({ from, to, annotations }) => [
			from,
			to,
			annotations.condition?.type,
		]),
	).toEqual([
		[
			"ruleset:available",
			"item:B",
			"count",
		],
		[
			"ruleset:blocked",
			"item:B",
			"count",
		],
		[
			"ruleset:blocked",
			"item:B",
			"exists",
		],
		[
			"ruleset:visible",
			"item:B",
			"exists",
		],
		[
			"ruleset:hidden",
			"item:B",
			"range",
		],
	]);
	expect(rules.every(({ operationId }) => operationId === undefined)).toBe(true);
	expect(
		facts.edges.some((edge) => edge.kind === "rule-reference" && edge.source[2] === "lines"),
	).toBe(false);
	expect(rules[0]?.annotations.condition).toMatchObject({
		count: 0,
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
	expect(shared).toHaveLength(2);
	expect(new Set(shared.map(({ to }) => to)).size).toBe(2);
	expect(new Set(shared.map(({ id }) => id)).size).toBe(2);
	const outcomeGates = facts.edges.filter(
		(edge) =>
			edge.operationId === operationId &&
			(edge.kind === "outcome-set-condition" || edge.kind === "outcome-condition"),
	);
	expect(outcomeGates).toHaveLength(16);
	expect(new Set(outcomeGates.map(({ id }) => id)).size).toBe(16);
	expect(outcomeGates).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				from: "item:A",
				to: "condition:blocked",
				kind: "outcome-set-condition",
				source: [
					"items",
					"A",
					"lines",
					0,
					"outcome",
					0,
					"enable",
				],
				annotations: expect.objectContaining({
					setIndex: 0,
					outcomeConditionField: "enable",
				}),
			}),
			expect.objectContaining({
				from: "item:A",
				to: "condition:blocked",
				kind: "outcome-condition",
				source: [
					"items",
					"A",
					"lines",
					0,
					"outcome",
					0,
					"roll",
					0,
					"outcome",
					0,
					"enable",
				],
				annotations: expect.objectContaining({
					setIndex: 0,
					rollIndex: 0,
					outcomeIndex: 0,
					outcomeConditionField: "enable",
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
	).toHaveLength(16);
	expect(indexed.outgoing.has("condition:blocked")).toBe(false);
	for (const operationId of [
		'["line","A-expiry"]',
		'["item:A","merge",0]',
		'["item:A","merge",2]',
	])
		expect(
			facts.edges.filter(
				(edge) =>
					edge.operationId === operationId &&
					(edge.kind === "outcome-set-condition" || edge.kind === "outcome-condition"),
			),
		).toHaveLength(4);
	const owner = config.items.A;
	if (owner === undefined) throw new Error("Missing graph fixture owner.");
	owner.lines.reverse();
	const reordered = compileGraphFactsFn(prepareGameConfigFn(config)).edges.filter(({ id }) =>
		outcomeGates.some((edge) => edge.id === id),
	);
	expect(reordered.map(({ id }) => id)).toEqual(outcomeGates.map(({ id }) => id));
	expect(reordered.every(({ source }) => source[3] === 1)).toBe(true);
});

it("retains unresolved authoring references and self output without importing runtime feasibility", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn(
				{
					A: itemFn("A", {
						lines: [
							expiryLineFn("A-expiry", outputFn("missing")),
							lineFn("L", {
								enable: "missing-condition",
								outcome: outputFn("A"),
							}),
						],
						lifetime: {
							durationMs: 100,
						},
						interval: {
							intervalMs: 100,
						},
						merge: [
							{
								action: "use",
								effect: "keep",
								target: {
									type: "item",
									itemUid: "A",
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
		"condition:missing-condition",
		"item:missing",
		"space:missing",
		"space:room-99",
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
				kind: "merge-target",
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
	const config = configFn(
		{
			[a]: itemFn(a, {
				lines: [
					lineFn(l, {
						outcome: outputFn("B"),
					}),
					lineFn("second", {
						outcome: outputFn("B"),
					}),
				],
			}),
			B: itemFn("B", {
				lines: [
					lineFn(`B:${l}`, {
						outcome: outputFn(a),
					}),
				],
			}),
		},
		{
			influences: [
				{
					uid: "wind",
					title: "Wind",
					conditionUid: "condition:always",
					modifier: {
						type: "duration-multiplier",
						multiplier: 0.5,
					},
				},
				{
					uid: "rain",
					title: "Rain",
					conditionUid: "condition:always",
					modifier: {
						type: "duration-adjustment",
						adjustMs: 500,
					},
				},
			],
		},
	);
	const boundUid = "P";
	const collisionUid = JSON.stringify([
		"production",
		boundUid,
	]);
	config.items[a]!.lines.push({
		...config.items[a]!.lines[0]!,
		uid: collisionUid,
	});
	config.items[a]!.production = {
		maxQueueSize: 2,
		lines: [
			{
				...constantProductionConditions,
				uid: boundUid,
				lineUid: l,
				runtimeMs: 1000,
				default: true,
				ui: "default",
				influences: [
					"wind",
					"rain",
				],
			},
			{
				...constantProductionConditions,
				uid: "P2",
				lineUid: "second",
				runtimeMs: 2000,
				default: false,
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
	const reordered = configFn(
		{
			...config.items,
			[a]: {
				...config.items[a],
				lines: [
					...config.items[a]!.lines,
				].reverse(),
				production: {
					...config.items[a]!.production!,
					lines: [
						...config.items[a]!.production!.lines,
					].reverse(),
				},
			},
		},
		{
			influences: config.influences,
		},
	);
	const after = compileGraphFactsFn(prepareGameConfigFn(reordered));
	expect(new Set(before.operations.map((operation) => operation.id)).size).toBe(
		before.operations.length,
	);
	expect(before.operations.find(({ id }) => id === boundOperationId)).toMatchObject({
		kind: "line",
		data: {
			uid: l,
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
					"line",
					collisionUid,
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
		(edge) =>
			edge.kind === "line-item-outcome" && edge.from === `item:${a}` && edge.source[3] === 0,
	)!;
	expect(after.edges.find((edge) => edge.id === original.id)?.source).toEqual([
		"items",
		a,
		"lines",
		2,
		"outcome",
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
		to: "influence:rain",
		source: [
			"items",
			a,
			"production",
			"lines",
			0,
			"influences",
			1,
		],
	});
	expect(after.edges.find((edge) => edge.id === influence?.id)).toMatchObject({
		source: [
			"items",
			a,
			"production",
			"lines",
			1,
			"influences",
			1,
		],
	});
	expect(
		compileGraphOperationIndexFn(before).participants.filter(
			(entry) => entry.edgeId === influence?.id,
		),
	).toMatchObject([
		{
			nodeId: "influence:rain",
			role: "reference",
		},
	]);
});

it("changing one selector retargets only its occurrence and leaves the earlier snapshot intact", () => {
	const config = configFn({
		A: itemFn("A", {
			lines: [
				lineFn("L", {
					input: [
						{
							type: "materials",
							query: queryFn("B"),
							quantity: {
								min: 1,
								max: 1,
							},
						},
					],
					outcome: outputFn("B"),
				}),
			],
		}),
		B: itemFn("B"),
		C: itemFn("C"),
	});
	const before = compileGraphFactsFn(prepareGameConfigFn(config));
	const edited = structuredClone(config);
	const input = edited.items.A!.lines[0]!.input[0];
	input.query.selector.itemUid = "C";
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
