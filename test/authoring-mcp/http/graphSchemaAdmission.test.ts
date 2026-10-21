import { afterEach, expect, it } from "vitest";

import { cleanupMcpHarnesses } from "./support/createMcpHarness";
import { createGraphDiscoveryFixtureFn, graphTextFn } from "./graphQuery.test/fixture";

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
