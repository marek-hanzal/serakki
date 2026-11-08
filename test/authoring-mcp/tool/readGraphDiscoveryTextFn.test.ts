import { expect, it } from "vitest";
import { readGraphDiscoveryTextFn } from "~/authoring-mcp/fn/readGraphDiscoveryTextFn";
import type { GraphDiscoveryMatch } from "~/graph/type/GraphDiscoveryMatch";
import type { GraphDiscoveryResult } from "~/graph/type/GraphDiscoveryResult";

const owner = 'item:puppy"\n]';
const target = "item:fawn";
const replacement = "item:puppy-fawn";
const operationId = "op_abc123";
const edgeId = JSON.stringify([
	operationId,
	[
		"target",
		"itemUid",
	],
	"interaction-selector",
]);
const resultFn = (): GraphDiscoveryResult => ({
	projectId: "project",
	revision: 9,
	snapshotId: 'snapshot"\n',
	status: "yes",
	truncated: false,
	reasons: [],
	expansions: 1,
	nodes: [
		{
			id: owner,
			kind: "item",
			title: "Puppy",
		},
		{
			id: target,
			kind: "item",
			title: "Fawn",
		},
		{
			id: replacement,
			kind: "item",
			title: "Puppy with Fawn",
		},
	],
	edges: [
		{
			id: edgeId,
			from: owner,
			to: target,
			kind: "interaction-selector",
			operationId,
			metadata: {},
		},
	],
	operations: [
		{
			id: operationId,
			kind: "interaction",
			selectorType: "item",
			title: "Puppy · Apply/Receive",
			owner,
			target,
			ownership: "source",
			hasOutcomes: true,
			on: "apply" as const,
			draggedOutcomeCount: 1,
			targetOutcomeCount: 1,
		},
	],
	paths: [],
});
const readTokenFn = (text: string, name: string): unknown => {
	const encoded = text.match(new RegExp(`${name}=("(?:[^"\\\\]|\\\\.)*"|[^;\\s]+)`))?.[1];
	return encoded?.startsWith('"') ? JSON.parse(encoded) : encoded;
};

it("preserves operation relevance order and interleaved parallel evidence without deduplicating", () => {
	const result = resultFn();
	const operations = [
		{
			...result.operations[0],
			id: "op_z",
		},
		{
			...result.operations[0],
			id: "op_a",
		},
	];
	const input: GraphDiscoveryMatch = {
		operationId: "op_z",
		nodeId: target,
		role: "input",
		edgeKind: "line-material",
		metadata: {
			inputIndex: 7,
			quantity: 2,
		},
	};
	const repeated: GraphDiscoveryMatch = {
		operationId: "op_a",
		nodeId: replacement,
		role: "output",
		edgeKind: "line-item-outcome",
		metadata: {
			chance: 0,
			alternative: true,
		},
	};
	const query = {
		kind: "operations" as const,
	};
	const rows = readGraphDiscoveryTextFn({
		type: "single",
		result: {
			...result,
			operations,
		},
		query: query,
	}).split("\n");
	const text = readGraphDiscoveryTextFn({
		type: "single",
		result: {
			...result,
			operations,
			matches: [
				repeated,
				input,
				repeated,
				{
					...input,
					metadata: {
						...input.metadata,
						inputIndex: 0,
					},
				},
			],
		},
		query: query,
	});
	expect(text.match(/operationId=op_[az]/g)).toEqual([
		"operationId=op_z",
		"operationId=op_a",
	]);
	expect(text).toBe(
		[
			...rows.slice(0, -2),
			rows.at(-2),
			"  input: Fawn [item:fawn] ×2; line-material; inputIndex=7",
			"  input: Fawn [item:fawn] ×2; line-material; inputIndex=0",
			rows.at(-1),
			...Array<string>(2).fill(
				"  output: Puppy with Fawn [item:puppy-fawn]; line-item-outcome; chance=0; alternative=true",
			),
		].join("\n"),
	);
});

it("keeps reverse paths in traversal order while displaying authored edge direction", () => {
	const result = resultFn();
	const text = readGraphDiscoveryTextFn({
		type: "single",
		result: {
			...result,
			paths: [
				{
					nodes: [
						target,
						owner,
					],
					edges: [
						edgeId,
					],
				},
			],
		},
		query: {
			kind: "path",
			from: target,
		},
	});
	expect(text).toContain(
		`Fawn [${target}] <--interaction-selector-- Puppy [${JSON.stringify(owner)}]`,
	);
	expect(text).toContain("on=apply; draggedOutcomes=");
	expect(text).not.toContain("edgeId=");
	expect(text).not.toContain(JSON.stringify(edgeId));
	expect(readTokenFn(text, "operationId")).toBe(operationId);
});

it("keeps the exact Atmosphere point UID in connection text", () => {
	const condition = 'condition:["puppy","weather"]';
	const atmosphere = "atmosphere:outdoors";
	const pointUid = "noon; not=false\n\u2028";
	const text = readGraphDiscoveryTextFn({
		type: "single",
		result: {
			...resultFn(),
			nodes: [
				{
					id: condition,
					kind: "condition",
					title: "Weather",
				},
				{
					id: atmosphere,
					kind: "atmosphere",
					title: "Outdoors",
				},
			],
			edges: [
				{
					id: "point-reference",
					from: condition,
					to: atmosphere,
					kind: "rule-atmosphere-point",
					metadata: {
						pointUid,
						not: true,
					},
				},
			],
			operations: [],
		},
		query: {
			kind: "connections",
			from: condition,
		},
	});

	expect(readTokenFn(text, "pointUid")).toBe(pointUid);
	expect(text).toContain('"; not=true');
});

it("retains line hydration identity without replaying operation details for every edge", () => {
	const result = resultFn();
	const lineUid = 'line"\n]';
	const lineId = JSON.stringify([
		"line",
		lineUid,
	]);
	const text = readGraphDiscoveryTextFn({
		type: "single",
		result: {
			...result,
			operations: [
				{
					id: lineId,
					kind: "line",
					title: "Craft",
					owner,
					lineUid,
					runtimeSeconds: 0.005,
					default: true,
					visibleConditionUid: "always",
					availableConditionUid: "always",
					runWhileConditionUid: "ongoing",
					hasOutcomes: true,
				},
			],
			edges: [
				0,
				1,
			].map((index) => ({
				id: `edge-${index}`,
				from: target,
				to: owner,
				kind: "line-material",
				operationId: lineId,
				metadata: {
					distance: "far",
					quantity: 2,
				},
			})),
		},
		query: {
			kind: "connections",
			from: owner,
		},
	});
	expect(readTokenFn(text, "lineUid")).toBe(lineUid);
	expect(text.match(/lineUid=/g)).toHaveLength(1);
	expect(text.match(/operationId=/g)).toHaveLength(1);
	expect(text.match(/--line-material-->/g)).toHaveLength(2);
	expect(text).toContain("distance=far; quantity=2");
	expect(text).toContain("runWhile Condition=");
	expect(text).toContain("ongoing");
});

it.each([
	"sequence",
	"roll",
	"roll-set",
] as const)("reports the authored Reaction %s Outcome form", (outcomeForm) => {
	const reactionUid = "reaction:fact-form";
	const text = readGraphDiscoveryTextFn({
		type: "single",
		result: {
			...resultFn(),
			operations: [
				{
					id: operationId,
					kind: "reaction",
					title: "React",
					owner,
					hasOutcomes: true,
					reactionUid,
					reactionConditionUid: "trigger",
					selfItemUids: [
						owner.slice("item:".length),
					],
					outcomeForm,
				},
			],
		},
		query: {
			kind: "operations",
		},
	});

	expect(readTokenFn(text, "outcomeForm")).toBe(outcomeForm);
	expect(readTokenFn(text, "reactionUid")).toBe(reactionUid);
	expect(readTokenFn(text, "operationId")).toBe(operationId);
});

it("keeps participant evidence local to each batch query sharing the same operation", () => {
	const result = resultFn();
	const base = {
		status: "yes" as const,
		truncated: false,
		reasons: [],
		expansions: 1,
		nodeIds: result.nodes.map((node) => node.id),
		edgeIds: [],
		operationIds: [
			operationId,
		],
		paths: [],
	};
	const text = readGraphDiscoveryTextFn({
		type: "batch",
		result: {
			...result,
			queries: [
				{
					...base,
					id: "inputs",
					matches: [
						{
							operationId,
							nodeId: target,
							role: "input",
							edgeKind: "line-material",
							metadata: {
								quantity: 2,
								distance: "far",
							},
						},
					],
				},
				{
					...base,
					id: "outputs",
					matches: [
						{
							operationId,
							nodeId: replacement,
							role: "output",
							edgeKind: "line-item-outcome",
							metadata: {
								quantityMin: 1,
								quantityMax: 2,
								chance: 0,
								alternative: true,
							},
						},
						{
							operationId,
							nodeId: replacement,
							role: "output",
							edgeKind: "line-item-outcome",
							metadata: {
								quantityMin: 4,
								quantityMax: 4,
								alternative: true,
							},
						},
					],
				},
				{
					...base,
					id: "references",
					matches: [
						{
							operationId,
							nodeId: target,
							role: "reference",
							edgeKind: "rule-reference",
							metadata: {
								distance: "close",
							},
						},
					],
				},
			],
		},
		queries: [
			"inputs",
			"outputs",
			"references",
		].map((id) => ({
			id,
			query: {
				kind: "operations",
			},
		})),
	});
	const [inputs, outputs, references] = text.split("Query: ").slice(1);
	expect(inputs).toContain("input: Fawn [item:fawn] ×2; line-material; distance=far");
	expect(inputs).not.toContain("  output:");
	expect(outputs).toContain(
		"output: Puppy with Fawn [item:puppy-fawn] ×1–2; line-item-outcome; chance=0; alternative=true",
	);
	expect(outputs).toContain("output: Puppy with Fawn [item:puppy-fawn] ×4;");
	expect(outputs).not.toContain("  input:");
	expect(references).toContain("references: Fawn [item:fawn]; rule-reference; distance=close");
	expect(references).not.toContain("  output:");
});

it("dereferences batch edges in each query's order, regardless of shared-table insertion order", () => {
	const result = resultFn();
	const second = {
		...result.edges[0],
		id: "second",
		to: replacement,
	};
	const edges = [
		result.edges[0],
		second,
	];
	const query = {
		kind: "traverse" as const,
		from: owner,
	};
	const standalone = readGraphDiscoveryTextFn({
		type: "single",
		result: {
			...result,
			edges,
		},
		query: query,
	});
	const batch = readGraphDiscoveryTextFn({
		type: "batch",
		result: {
			...result,
			edges: [
				...edges,
			].reverse(),
			queries: [
				{
					id: "ordered",
					status: result.status,
					truncated: false,
					reasons: [],
					expansions: 1,
					nodeIds: result.nodes.map((node) => node.id),
					edgeIds: edges.map((edge) => edge.id),
					operationIds: result.operations.map((operation) => operation.id),
					paths: [],
				},
			],
		},
		queries: [
			{
				id: "ordered",
				query,
			},
		],
	});
	expect(batch.split("Query: ordered\n")[1]).toBe(
		standalone.slice(standalone.indexOf("Status:")),
	);
});
