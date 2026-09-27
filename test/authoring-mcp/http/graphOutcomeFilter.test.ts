import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { adversarialConfigFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import { graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("exposes authored outcome-type filters through registered operations and batch tools", async () => {
	const harness = await createMcpHarness();
	const config = adversarialConfigFn();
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
	const client = await connectMcpClient(harness.port);
	const descriptor = (await client.listTools()).tools.find(
		(tool) => tool.name === "graph_operations",
	);
	expect(descriptor?.description).toContain("filter.outcomeType");
	const schema = toolJsonFn<unknown>(
		await client.callTool({
			name: "graph_schema_json",
			arguments: {},
		}),
	);
	expect(JSON.stringify(schema)).toContain("outcomeType");
	const query = {
		filter: {
			outcomeType: "template",
		},
	};
	const listed = graphTextFn(
		await client.callTool({
			name: "graph_operations",
			arguments: query,
		}),
	);
	expect(listed.text).toContain("A-L");
	const counted = graphTextFn(
		await client.callTool({
			name: "graph_operations",
			arguments: {
				...query,
				aggregate: {
					mode: "count",
				},
			},
		}),
	);
	expect(counted.text).toContain("Count: 1");
	const batch = graphTextFn(
		await client.callTool({
			name: "graph_batch",
			arguments: {
				queries: [
					{
						id: "templates",
						query: {
							kind: "operations",
							...query,
						},
					},
				],
			},
		}),
	);
	expect(batch.text).toContain("A-L");
	expect(batch.text).not.toContain("Error:");
});
