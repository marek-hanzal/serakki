import Ajv2020 from "ajv/dist/2020";
import { afterEach, expect, it } from "vitest";
import { z } from "zod";

import { GraphBatchQuerySchema } from "~/graph/schema/GraphBatchQuerySchema";
import { GraphDiscoveryQuerySchema } from "~/graph/schema/GraphDiscoveryQuerySchema";
import { cleanupMcpHarnesses } from "./support/createMcpHarness";
import { createGraphDiscoveryFixtureFn, graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";

afterEach(cleanupMcpHarnesses);

const documentSchema = z.object({
	admission: z.object({
		jsonSchemaComplete: z.boolean(),
		canonicalValidationKeyword: z.string(),
		canonicalValidation: z.object({
			batch: z.object({
				tool: z.string(),
				queryPath: z.string(),
				errors: z.string(),
			}),
		}),
	}),
	querySchema: z.record(z.string(), z.unknown()),
	batchSchema: z.record(z.string(), z.unknown()),
});

it("exports deep traversal admission consistently through discovery and tools/list", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const document = documentSchema.parse(
		toolJsonFn(
			await client.callTool({
				name: "graph_schema_json",
				arguments: {},
			}),
		),
	);
	const { tools } = await client.listTools();
	const focused = tools.find((tool) => tool.name === "graph_traverse");
	if (focused === undefined) throw new Error("Missing graph_traverse.");
	const ajv = new Ajv2020({
		strict: false,
	});
	const unionFn = ajv.compile(document.querySchema);
	const focusedFn = new Ajv2020({
		strict: false,
	}).compile(focused.inputSchema);
	const cases = [
		{
			input: {},
			valid: true,
		},
		{
			input: {
				kinds: [],
			},
			valid: true,
		},
		{
			input: {
				maxDepth: 1,
			},
			valid: true,
		},
		{
			input: {
				maxDepth: 2,
			},
			valid: false,
		},
		{
			input: {
				maxDepth: 2,
				kinds: [],
			},
			valid: false,
		},
		{
			input: {
				maxDepth: 2,
				kinds: [
					"line-material",
				],
			},
			valid: true,
		},
		{
			input: {
				maxDepth: 2,
				kinds: [
					"line-material",
				],
				extra: true,
			},
			valid: false,
		},
	];
	for (const { input, valid } of cases) {
		const arguments_ = {
			from: "item:puppy",
			...input,
		};
		const query = {
			kind: "traverse",
			...arguments_,
		};
		expect(unionFn(query)).toBe(valid);
		expect(focusedFn(arguments_)).toBe(valid);
		expect(GraphDiscoveryQuerySchema.safeParse(query).success).toBe(valid);
		const result = await client.callTool({
			name: "graph_traverse",
			arguments: arguments_,
		});
		expect(result.isError === true).toBe(!valid);
	}
});

it("declares numeric ordering as canonical admission and applies the same rule to focused and batch queries", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const document = documentSchema.parse(
		toolJsonFn(
			await client.callTool({
				name: "graph_schema_json",
				arguments: {},
			}),
		),
	);
	expect(document.admission.jsonSchemaComplete).toBe(false);
	expect(document.admission.canonicalValidation.batch).toEqual({
		tool: "graph_batch",
		queryPath: "queries[].query",
		errors: "per-entry",
	});
	const { tools } = await client.listTools();
	const focused = tools.find((tool) => tool.name === "graph_operations");
	if (focused === undefined) throw new Error("Missing graph_operations.");
	const filterSchema = z.object({
		properties: z.object({
			filter: z.object({
				properties: z.object({
					weight: z.record(z.string(), z.unknown()),
				}),
			}),
		}),
	});
	const variants = z
		.object({
			oneOf: z.array(z.record(z.string(), z.unknown())),
		})
		.parse(document.querySchema).oneOf;
	const dispatch = variants.find((schema) => filterSchema.safeParse(schema).success);
	if (dispatch === undefined) throw new Error("Missing operations dispatch schema.");
	for (const schema of [
		focused.inputSchema,
		dispatch,
	]) {
		const range = filterSchema.parse(schema).properties.filter.properties.weight;
		expect(range[document.admission.canonicalValidationKeyword]).toEqual([
			"nonempty-numeric-range",
		]);
	}
	const unionFn = new Ajv2020({
		strict: false,
	}).compile(document.querySchema);
	const focusedFn = new Ajv2020({
		strict: false,
	}).compile(focused.inputSchema);
	const cases = [
		{
			id: "empty",
			bounds: {},
			structural: false,
			valid: false,
		},
		{
			id: "bounded",
			bounds: {
				gte: 4,
				lte: 5,
			},
			structural: true,
			valid: true,
		},
		{
			id: "inverted",
			bounds: {
				gte: 5,
				lte: 4,
			},
			structural: true,
			valid: false,
		},
		{
			id: "inclusive-point",
			bounds: {
				gte: 5,
				lte: 5,
			},
			structural: true,
			valid: true,
		},
		{
			id: "exclusive-point",
			bounds: {
				gt: 5,
				lte: 5,
			},
			structural: true,
			valid: false,
		},
		{
			id: "mixed-bounds",
			bounds: {
				gte: 1,
				gt: 6,
				lte: 5,
			},
			structural: true,
			valid: false,
		},
		{
			id: "unknown",
			bounds: {
				gte: 1,
				extra: 2,
			},
			structural: false,
			valid: false,
		},
	];
	for (const { bounds, structural, valid } of cases) {
		const arguments_ = {
			filter: {
				weight: bounds,
			},
		};
		const query = {
			kind: "operations",
			...arguments_,
		};
		expect(unionFn(query)).toBe(structural);
		expect(focusedFn(arguments_)).toBe(structural);
		expect(GraphDiscoveryQuerySchema.safeParse(query).success).toBe(valid);
		const result = await client.callTool({
			name: "graph_operations",
			arguments: arguments_,
		});
		expect(result.isError === true).toBe(!valid);
	}
	const batch = graphTextFn(
		await client.callTool({
			name: document.admission.canonicalValidation.batch.tool,
			arguments: {
				queries: cases.map(({ id, bounds }) => ({
					id,
					query: {
						kind: "operations",
						filter: {
							weight: bounds,
						},
					},
				})),
			},
		}),
	);
	const sections = batch.text.split(/^Query: /m).slice(1);
	for (const [index, scenario] of cases.entries()) {
		expect(sections[index]?.includes("Error: invalid-query")).toBe(!scenario.valid);
	}
});

it("marks batch identifier uniqueness as canonical validation instead of claiming complete structural admission", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const document = documentSchema.parse(
		toolJsonFn(
			await client.callTool({
				name: "graph_schema_json",
				arguments: {},
			}),
		),
	);
	expect(document.batchSchema[document.admission.canonicalValidationKeyword]).toEqual([
		"unique-query-ids",
	]);
	const request = {
		queries: [
			{
				id: "same",
				query: {
					kind: "operations",
				},
			},
			{
				id: "same",
				query: {
					kind: "operations",
				},
			},
		],
	};
	expect(
		new Ajv2020({
			strict: false,
		}).compile(document.batchSchema)(request),
	).toBe(true);
	expect(GraphBatchQuerySchema.safeParse(request).success).toBe(false);
	expect(
		(
			await client.callTool({
				name: "graph_batch",
				arguments: request,
			})
		).isError,
	).toBe(true);
});
