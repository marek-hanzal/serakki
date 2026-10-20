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
	"merge-target",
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
			kind: "merge-target",
			operationId,
			metadata: {},
		},
	],
	operations: [
		{
			id: operationId,
			kind: "merge",
			title: "Puppy · Merge",
			owner,
			target,
			replacement,
			action: "consume",
			effect: "replace",
			ownership: "source",
			hasOutcomes: true,
		},
	],
	paths: [],
});
const readTokenFn = (text: string, name: string): unknown => {
	const encoded = text.match(new RegExp(`${name}=("(?:[^"\\\\]|\\\\.)*"|[^;\\s]+)`))?.[1];
	return encoded?.startsWith('"') ? JSON.parse(encoded) : encoded;
};

it("presents merge participants once and preserves exact opaque identities for hydration", () => {
	const result = resultFn();
	const text = readGraphDiscoveryTextFn({
		type: "single",
		result: result,
		query: {
			kind: "operations",
		},
	});
	expect(text).toContain(
		`Puppy [${JSON.stringify(owner)}] + Fawn [${target}] → Puppy with Fawn [${replacement}]`,
	);
	expect(text.match(/Puppy with Fawn/g)).toHaveLength(1);
	expect(readTokenFn(text, "operationId")).toBe(operationId);
	expect(text).toContain(
		"action=consume; effect=replace; ownership=source; additional outcomes=true",
	);
	expect(JSON.parse(text.match(/^Snapshot: (.+)$/m)![1])).toBe(result.snapshotId);
	expect(text).toContain("Revision: 9");
});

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
			mode: "reserve",
			quantityMin: 1,
			quantityMax: 2,
		},
	};
	const repeated: GraphDiscoveryMatch = {
		operationId: "op_a",
		nodeId: replacement,
		role: "output",
		edgeKind: "merge-item-outcome",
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
			"  input: Fawn [item:fawn] ×1–2; line-material; inputIndex=7; mode=reserve",
			"  input: Fawn [item:fawn] ×1–2; line-material; inputIndex=0; mode=reserve",
			rows.at(-1),
			...Array<string>(2).fill(
				"  output: Puppy with Fawn [item:puppy-fawn]; merge-item-outcome; chance=0; alternative=true",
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
	expect(text).toContain(`Fawn [${target}] <--merge-target-- Puppy [${JSON.stringify(owner)}]`);
	expect(text).toContain(`replacement=Puppy with Fawn [${replacement}]`);
	expect(text).not.toContain("edgeId=");
	expect(text).not.toContain(JSON.stringify(edgeId));
	expect(readTokenFn(text, "operationId")).toBe(operationId);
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
					trigger: "manual",
					weight: 1,
					show: true,
					enable: true,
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
					mode: "reserve",
					distance: "far",
					quantityMin: 1,
					quantityMax: 2,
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
	expect(text).toContain("mode=reserve; distance=far; quantityMin=1; quantityMax=2");
});

it("renders one batch snapshot and preserves per-query partial results, errors and continuation", () => {
	const result = resultFn();
	const cursor = 'cursor"\n';
	const refs = {
		nodeIds: result.nodes.map((node) => node.id),
		edgeIds: [],
		operationIds: [
			operationId,
		],
		paths: [],
		expansions: 1,
	};
	const text = readGraphDiscoveryTextFn({
		type: "batch",
		result: {
			...result,
			queries: [
				{
					id: "merges",
					...refs,
					status: "yes",
					truncated: true,
					reasons: [
						"limit",
					],
					nextCursor: cursor,
				},
				{
					id: "invalid",
					...refs,
					status: "unknown",
					truncated: false,
					reasons: [],
					error: {
						reason: "invalid-query",
						message: "Missing root",
					},
				},
			],
		},
		queries: [
			{
				id: "merges",
				query: {
					kind: "operations",
				},
			},
			{
				id: "invalid",
				query: {
					kind: "path",
				},
			},
		],
	});
	expect(text.match(/^Project:/gm)).toHaveLength(1);
	expect(text.match(/^Revision:/gm)).toHaveLength(1);
	expect(text.match(/^Snapshot:/gm)).toHaveLength(1);
	const [merges, invalid] = text.split("Query: ").slice(1);
	expect(merges).toContain("Status: yes; truncated: true");
	expect(JSON.parse(merges.match(/^Cursor: (.+)$/m)![1])).toBe(cursor);
	expect(readTokenFn(merges, "operationId")).toBe(operationId);
	expect(invalid).toContain("Status: unknown; truncated: false");
	expect(invalid).toContain("Error: invalid-query\n  Missing root");
	expect(invalid).not.toContain("operationId=");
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
								quantityMin: 1,
								quantityMax: 2,
								mode: "reserve",
								distance: "far",
								unitCost: 3,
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
							edgeKind: "merge-item-outcome",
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
							edgeKind: "merge-item-outcome",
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
	expect(inputs).toContain(
		"input: Fawn [item:fawn] ×1–2; line-material; mode=reserve; distance=far; unitCost=3",
	);
	expect(inputs).not.toContain("  output:");
	expect(outputs).toContain(
		"output: Puppy with Fawn [item:puppy-fawn] ×1–2; merge-item-outcome; chance=0; alternative=true",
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
