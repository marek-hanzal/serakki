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

it("renders bounded path-aware graph batch errors beside unaffected results", async () => {
	const harness = await createMcpHarness();
	const config = configFn({
		source: itemFn("source"),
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
	const extra = Object.fromEntries(
		Array.from(
			{
				length: 12,
			},
			(_, index) => [
				`čudlík${index}`,
				true,
			],
		),
	);
	const batch = graphTextFn(
		await client.callTool({
			name: "graph_batch",
			arguments: {
				queries: [
					{
						id: "unknown",
						query: {
							kind: "operations",
							filter: {
								clcok: true,
							},
						},
					},
					{
						id: "enum",
						query: {
							kind: "operations",
							filter: {
								trigger: "zlé",
							},
						},
					},
					{
						id: "range",
						query: {
							kind: "operations",
							filter: {
								runtimeSeconds: {
									gte: 10,
									lte: 5,
								},
							},
						},
					},
					{
						id: "index",
						query: {
							kind: "operations",
							operationKinds: [
								"line",
								"zlé",
							],
						},
					},
					{
						id: "many",
						query: {
							kind: "operations",
							filter: extra,
						},
					},
					{
						id: "valid",
						query: {
							kind: "search",
							query: "item:source",
						},
					},
				],
			},
		}),
	);
	const [, unknown, invalidEnum, range, index, many, valid] = batch.text.split(/^Query: /m);
	expect(unknown).toContain("Error: invalid-query");
	expect(unknown).toContain("filter.clcok: unrecognized_keys: Unrecognized key");
	expect(invalidEnum).toContain("filter.trigger: invalid_value:");
	expect(range).toContain("filter.runtimeSeconds: custom:");
	expect(index).toContain("operationKinds[1]: invalid_value:");
	expect(many).toContain('filter["čudlík0"]: unrecognized_keys:');
	expect(many).toContain("2 more validation issue(s)");
	expect(batch.text).not.toContain("\\n");
	expect(batch.text).not.toContain('\\"');
	expect(valid).toContain("[item:source]");
	expect(valid).not.toContain("Error:");
	const directInvalid = await client.callTool({
		name: "graph_operations",
		arguments: {
			filter: {
				clcok: true,
			},
		},
	});
	expect(directInvalid.isError).toBe(true);
	expect(directInvalid.content[0]).toMatchObject({
		text: expect.stringContaining('filter: Unrecognized key: "clcok"'),
	});
	const direct = await client.callTool({
		name: "graph_connections",
		arguments: {
			from: "item:unknown",
		},
	});
	expect(direct.isError).toBe(true);
	expect(direct.content[0]).toMatchObject({
		text: expect.stringContaining("missing-node"),
	});
	const stale = await client.callTool({
		name: "graph_connections",
		arguments: {
			from: "item:source",
			revision: 1,
		},
	});
	expect(stale.isError).toBe(true);
	expect(stale.content[0]).toMatchObject({
		text: expect.stringContaining("stale-revision"),
	});
	const staleSnapshot = await client.callTool({
		name: "graph_connections",
		arguments: {
			from: "item:source",
			snapshotId: "other-snapshot",
		},
	});
	expect(staleSnapshot.isError).toBe(true);
	expect(staleSnapshot.content[0]).toMatchObject({
		text: expect.stringContaining("stale-snapshot"),
	});
});
