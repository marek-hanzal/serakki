import { afterEach, expect, it, vi } from "vitest";

import { cleanupMcpHarnesses } from "./support/createMcpHarness";
import { createGraphDiscoveryFixtureFn, graphTextFn } from "./graphQuery.test/fixture";

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanupMcpHarnesses();
});

it("renders mixed focused batches over one snapshot with query-local flows, errors and reusable connections continuation", async () => {
	const { client, repository } = await createGraphDiscoveryFixtureFn();
	const readSpy = vi.spyOn(repository, "readProjectSnapshotFx");
	const batch = graphTextFn(
		await client.callTool({
			name: "graph_batch",
			arguments: {
				queries: [
					{
						id: "links",
						query: {
							kind: "connections",
							from: "item:puppy",
							limit: 1,
						},
					},
					{
						id: "flow",
						query: {
							kind: "flow",
							from: "item:fawn",
							to: "item:paired",
						},
					},
					{
						id: "path",
						query: {
							kind: "path",
							from: "item:fawn",
							to: "item:puppy",
							kinds: [
								"line-material",
							],
						},
					},
					{
						id: "invalid",
						query: {
							kind: "flow",
							from: "item:fawn",
						},
					},
				],
			},
		}),
	);
	expect(readSpy).toHaveBeenCalledTimes(1);
	const [, links, flow, path, invalid] = batch.text.split(/^Query: /m);
	expect(links).toContain("truncated: true");
	expect(flow).toContain("truncated: false");
	expect(flow).toContain("Flow 1:");
	expect(path).toContain("Path 1:");
	expect(path).not.toContain("Flow 1:");
	expect(invalid).toContain("Error: invalid-query");
	expect(batch.nextCursor).toBeDefined();
	const next = graphTextFn(
		await client.callTool({
			name: "graph_connections",
			arguments: {
				from: "item:puppy",
				limit: 1,
				cursor: batch.nextCursor,
				revision: batch.revision,
				snapshotId: batch.snapshotId,
			},
		}),
	);
	expect(next.snapshotId).toBe(batch.snapshotId);
	expect(next.text).toMatch(/Status: yes/);
});
