import Ajv2020 from "ajv/dist/2020";
import { isMatching, P } from "ts-pattern";
import { GraphDiscoveryQuerySchema } from "~/graph/schema/GraphDiscoveryQuerySchema";
import { afterEach, assert, expect, it } from "vitest";

import { cleanupMcpHarnesses } from "./support/createMcpHarness";
import { createGraphDiscoveryFixtureFn, graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";

afterEach(cleanupMcpHarnesses);

it("rejects unscoped deep traversal through the focused tool", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const cases = [
		{
			input: {
				kinds: [],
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
	];
	for (const { input, valid } of cases) {
		const arguments_ = {
			from: "item:puppy",
			...input,
		};
		const result = await client.callTool({
			name: "graph_traverse",
			arguments: arguments_,
		});
		expect(result.isError === true).toBe(!valid);
	}
});

it("isolates inverted numeric bounds in focused and batch admission", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const cases = [
		{
			id: "bounded",
			bounds: {
				gte: 4,
				lte: 5,
			},
			valid: true,
		},
		{
			id: "inverted",
			bounds: {
				gte: 5,
				lte: 4,
			},
			valid: false,
		},
	];
	for (const { bounds, valid } of cases) {
		const arguments_ = {
			filter: {
				weight: bounds,
			},
		};
		const result = await client.callTool({
			name: "graph_operations",
			arguments: arguments_,
		});
		expect(result.isError === true).toBe(!valid);
	}
	const batch = graphTextFn(
		await client.callTool({
			name: "graph_batch",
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

it("rejects duplicate batch query identifiers before dispatch", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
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
		(
			await client.callTool({
				name: "graph_batch",
				arguments: request,
			})
		).isError,
	).toBe(true);
});

it("admits every search node kind advertised by graph schema discovery", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const guidance = toolJsonFn<string>(
		await client.callTool({
			name: "graph_schema_json",
			arguments: {
				pointer: "/semantics/search",
			},
		}),
	);
	const advertised = guidance.match(/nodeKinds \(([^)]+)\)/)?.[1];
	assert.isDefined(advertised);
	const nodeKinds = advertised.split(", ");
	const { tools } = await client.listTools();
	const search = tools.find(({ name }) => name === "graph_search");
	expect(search?.inputSchema).toMatchObject({
		properties: {
			nodeKinds: {
				items: {
					enum: nodeKinds,
				},
			},
		},
	});
	for (const kind of nodeKinds) {
		const result = await client.callTool({
			name: "graph_search",
			arguments: {
				query: "puppy",
				nodeKinds: [
					kind,
				],
			},
		});
		expect(
			result.isError,
			JSON.stringify({
				kind,
				content: result.content,
			}),
		).not.toBe(true);
	}
});

it("advertises the published operations filters and admits every advertised grouping", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const readGuidanceFn = async (pointer: string) =>
		toolJsonFn<string>(
			await client.callTool({
				name: "graph_schema_json",
				arguments: {
					pointer,
				},
			}),
		);
	const guidance = await readGuidanceFn("/semantics/operations");
	const fields = guidance.match(/Accepted filter fields \(([^)]+)\)/)?.[1];
	assert.isDefined(fields);
	const { tools } = await client.listTools();
	const filter = tools.find(({ name }) => name === "graph_operations")?.inputSchema.properties
		?.filter;
	assert(
		isMatching(
			{
				properties: P.record(P.string, P.unknown),
			},
			filter,
		),
	);
	expect(fields.split(", ")).toEqual(Object.keys(filter.properties));

	const grouping = await readGuidanceFn("/semantics/aggregation");
	const keys = grouping.match(/by: ([^}]+)\}/)?.[1];
	assert.isDefined(keys);
	for (const by of keys.split("|")) {
		const result = await client.callTool({
			name: "graph_operations",
			arguments: {
				filter: {
					interactionBranch: "dragged",
				},
				aggregate: {
					mode: "group",
					by,
				},
			},
		});
		expect(
			result.isError,
			JSON.stringify({
				by,
				content: result.content,
			}),
		).not.toBe(true);
	}
});

it("publishes graph examples admitted by the advertised tool inputs", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const examples = toolJsonFn<
		readonly {
			tool: string;
			arguments: Record<string, unknown>;
		}[]
	>(
		await client.callTool({
			name: "graph_schema_json",
			arguments: {
				pointer: "/examples",
			},
		}),
	);
	expect(examples.length).toBeGreaterThan(0);
	const { tools } = await client.listTools();
	const ajv = new Ajv2020({
		strict: false,
		validateFormats: false,
	});
	for (const example of examples) {
		const input = tools.find(({ name }) => name === example.tool)?.inputSchema;
		assert.isDefined(input);
		const validate = ajv.compile(input);
		expect(
			validate(example.arguments),
			JSON.stringify({
				example,
				errors: validate.errors,
			}),
		).toBe(true);
		if (example.tool === "graph_batch") {
			const { queries } = example.arguments;
			assert(
				isMatching(
					P.array({
						query: P.unknown,
					}),
					queries,
				),
			);
			for (const { query } of queries)
				expect(GraphDiscoveryQuerySchema.safeParse(query).success).toBe(true);
		}
	}
});
