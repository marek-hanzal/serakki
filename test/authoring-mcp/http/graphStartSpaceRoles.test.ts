import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { configFn, itemFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import { graphTextFn } from "./graphQuery.test/fixture";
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
});
