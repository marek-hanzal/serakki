import Ajv2020 from "ajv/dist/2020";
import { Effect } from "effect";

import { afterEach, expect, it } from "vitest";
import { z } from "zod";

import type { GraphOperationReadResult } from "~/graph/type/GraphOperationReadResult";
import {
	configFn,
	itemFn,
	lineFn,
	outputFn,
} from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";
import { graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";

afterEach(cleanupMcpHarnesses);

const fixtureFn = async () => {
	const harness = await createMcpHarness();
	const config = configFn({
		unlit: itemFn("unlit", {
			title: "Unlit Candle",
			lifetime: {
				enable: true,
				rules: [],
				durationMs: 30000,
			},
			interval: {
				intervalMs: 30000,
			},
			lines: Array.from(
				{
					length: 6,
				},
				(_, index) =>
					lineFn(`light-${index}`, {
						runtimeMs: 30000,
						trigger: "clock-interval",
						weight: 30,
						outcome: outputFn("candle"),
					}),
			),
		}),
		candle: itemFn("candle", {
			title: "Candle",
		}),
	});
	await Effect.runPromise(
		harness.repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: [],
		}),
	);
	harness.ownership.setProjectContextFn(config.meta.id);
	await Effect.runPromise(harness.ownership.startLocalFx);
	return {
		config,
		client: await connectMcpClient(harness.port),
	};
};

it("admits current seconds ranges through direct and batch tools and preserves canonical hydration", async () => {
	const { client, config } = await fixtureFn();
	const query = {
		filter: {
			runtimeSeconds: {
				gte: 30,
				lt: 120,
			},
		},
	};
	const direct = graphTextFn(
		await client.callTool({
			name: "graph_operations",
			arguments: query,
		}),
	);
	const listed = graphTextFn(
		await client.callTool({
			name: "graph_batch",
			arguments: {
				queries: [
					{
						id: "matches",
						query: {
							kind: "operations",
							...query,
						},
					},
				],
			},
		}),
	);
	expect(direct.operationIds).toHaveLength(6);
	expect(listed.operationIds).toEqual(direct.operationIds);

	const hydrated = toolJsonFn<GraphOperationReadResult>(
		await client.callTool({
			name: "graph_operations_json",
			arguments: {
				revision: listed.revision,
				snapshotId: listed.snapshotId,
				operationIds: listed.operationIds,
			},
		}),
	);
	expect(hydrated.issues).toEqual([]);
	expect(hydrated.operations.map((operation) => operation.data)).toEqual(
		config.items.unlit.lines,
	);
});

it("preserves focused graph admission across compact catalog and documented discovery", async () => {
	const { client } = await fixtureFn();
	const { tools } = await client.listTools();
	const discovery = toolJsonFn<{
		examples: readonly {
			tool: string;
			arguments: Record<string, unknown>;
		}[];
		querySchema: {
			$defs: Record<string, unknown>;
			oneOf: {
				properties: Record<string, unknown>;
				required?: string[];
			}[];
		};
	}>(
		await client.callTool({
			name: "graph_schema_json",
			arguments: {},
		}),
	);
	for (const tool of tools.filter((tool) =>
		/^graph_(search|connections|operations|path|flow|traverse|audit)$/.test(tool.name),
	)) {
		const kind = tool.name.slice("graph_".length);
		const variant = discovery.querySchema.oneOf.find(
			(variant) =>
				z
					.object({
						const: z.string(),
					})
					.parse(variant.properties.kind).const === kind,
		)!;
		const { kind: _kind, ...properties } = variant.properties;
		expect(Object.keys(tool.inputSchema.properties ?? {}).sort()).toEqual(
			Object.keys(properties).sort(),
		);
		expect(tool.inputSchema.required ?? []).toEqual(
			(variant.required ?? []).filter((key) => key !== "kind"),
		);
		const ajv = new Ajv2020({
			strict: false,
		});
		const compact = ajv.compile(tool.inputSchema);
		const documented = ajv.compile({
			$defs: discovery.querySchema.$defs,
			type: "object",
			additionalProperties: false,
			properties,
			required: (variant.required ?? []).filter((key) => key !== "kind"),
		});
		const examples = discovery.examples.filter((example) => example.tool === tool.name);
		expect(examples.length, tool.name).toBeGreaterThan(0);
		for (const { arguments: input } of examples) {
			expect(documented(input), tool.name).toBe(true);
			expect(compact(input), tool.name).toBe(true);
			for (const invalid of [
				{
					...input,
					unexpected: true,
				},
				{
					...input,
					limit: 201,
				},
			]) {
				expect(documented(invalid), tool.name).toBe(false);
				expect(compact(invalid), tool.name).toBe(false);
			}
		}
	}
});
