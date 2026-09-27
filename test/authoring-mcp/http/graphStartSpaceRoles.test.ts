import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { configFn, itemFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import { graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("keeps current and assigned Start space occurrences distinct in compact graph queries", async () => {
	const harness = await createMcpHarness();
	const config = configFn({
		A: itemFn("A"),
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
	const client = await connectMcpClient(harness.port);
	const schema = toolJsonFn<{
		edgeKinds: Record<string, string>;
	}>(
		await client.callTool({
			name: "graph_schema_json",
			arguments: {},
		}),
	);
	expect(schema.edgeKinds["start-space"]).toContain("role=current");
	expect(schema.edgeKinds["start-space"]).toContain("role=assignment");
	const query = {
		from: "start",
		direction: "out",
		kinds: [
			"start-space",
		],
	};
	const connections = graphTextFn(
		await client.callTool({
			name: "graph_connections",
			arguments: query,
		}),
	);
	expect(connections.text.match(/--start-space-->/g)).toHaveLength(2);
	expect(connections.text).toContain("role=current");
	expect(connections.text).toContain("role=assignment");
	const traverse = graphTextFn(
		await client.callTool({
			name: "graph_traverse",
			arguments: {
				from: "start",
				direction: "out",
				kinds: [
					"start-space",
				],
			},
		}),
	);
	expect(traverse.text).toContain("role=current");
	expect(traverse.text).toContain("role=assignment");
	const path = graphTextFn(
		await client.callTool({
			name: "graph_path",
			arguments: {
				from: "start",
				to: "space:0",
				direction: "out",
				kinds: [
					"start-space",
				],
			},
		}),
	);
	expect(path.text).toContain("role=current");
	expect(path.text).toContain("role=assignment");
	const batch = graphTextFn(
		await client.callTool({
			name: "graph_batch",
			arguments: {
				queries: [
					{
						id: "start",
						query: {
							kind: "connections",
							...query,
						},
					},
				],
			},
		}),
	);
	expect(batch.text).toContain("role=current");
	expect(batch.text).toContain("role=assignment");
	const assignedTemplate = graphTextFn(
		await client.callTool({
			name: "graph_connections",
			arguments: {
				from: "space:0",
				direction: "out",
				kinds: [
					"start-template",
				],
			},
		}),
	);
	expect(assignedTemplate.text).toContain("template:T");
});
