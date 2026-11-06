import { isMatching, P } from "ts-pattern";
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

	const filters = {
		from: "item:puppy",
		direction: "both",
		kinds: [
			"line-material",
			"interaction-selector",
		],
		limit: 1,
	};
	const connectionsFn = (args: Record<string, unknown>) =>
		client.callTool({
			name: "graph_connections",
			arguments: args,
		});
	const firstResult = await connectionsFn(filters);
	const first = graphTextFn(firstResult);
	const encoded = /^Continue: graph_connections\((.+)\)$/m.exec(first.text)?.[1];
	if (encoded === undefined) throw new Error("Missing graph_connections continuation call.");
	const structured = firstResult.structuredContent;
	if (
		!isMatching(
			{
				continue: {
					name: "graph_connections",
					arguments: P.record(P.string, P.unknown),
				},
			},
			structured,
		)
	)
		throw new Error("Missing structured graph_connections continuation.");
	const continuation = structured.continue;
	expect(continuation.arguments).toMatchObject({
		...filters,
		cursor: first.nextCursor,
		revision: first.revision,
		snapshotId: first.snapshotId,
	});
	expect(JSON.parse(encoded)).toEqual(continuation.arguments);
	const second = graphTextFn(await client.callTool(continuation));
	expect(second.snapshotId).toBe(first.snapshotId);
	expect(second.text).toMatch(/Status: yes/);
	expect(second.text.split("\n").filter((line) => line.includes("-->"))).not.toEqual(
		first.text.split("\n").filter((line) => line.includes("-->")),
	);
	const completeResult = await connectionsFn({
		...filters,
		limit: 200,
	});
	const complete = graphTextFn(completeResult);
	expect(complete.nextCursor).toBeUndefined();
	expect(complete.text).not.toMatch(/^Continue:/m);
	expect(completeResult.structuredContent ?? {}).not.toHaveProperty("continue");
});
