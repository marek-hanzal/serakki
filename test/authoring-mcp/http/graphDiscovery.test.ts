import { afterEach, expect, it, vi } from "vitest";
import { cleanupMcpHarnesses } from "./support/createMcpHarness";
import { createGraphDiscoveryFixtureFn, graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";
import type { GraphOperationReadResult } from "~/graph/type/GraphOperationReadResult";

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanupMcpHarnesses();
});

it("explains local and rootless merge interactions in text with exact identities for selective hydration", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const local = graphTextFn(
		await client.callTool({
			name: "graph_connections",
			arguments: {
				from: "item:puppy",
			},
		}),
	);
	expect(local.text).toMatch(/Status: yes.*truncated: false/);
	expect(local.text).toContain("line-material");
	expect(local.text).toContain("merge-target");
	expect(local.text).toContain("Feed Puppy");
	expect(local.text).not.toContain("PRIVATE_");
	expect(local.text.trimStart().startsWith("{")).toBe(false);
	const all = graphTextFn(
		await client.callTool({
			name: "graph_operations",
			arguments: {
				operationKinds: [
					"merge",
				],
			},
		}),
	);
	expect(all.operationIds).toHaveLength(3);
	expect(all.text).not.toContain("edgeId=");
	const replacement = all.text
		.split("\n")
		.find((line) => line.includes("action=consume") && line.includes("effect=replace"));
	expect(replacement).toBeDefined();
	expect(replacement).toContain("Beagle Puppy");
	expect(replacement).toContain("Fawn");
	expect(replacement).toContain("Beagle Puppy With Fawn");
	expect(all.text).not.toContain("PRIVATE_");
	const target = graphTextFn(
		await client.callTool({
			name: "graph_operations",
			arguments: {
				operationKinds: [
					"merge",
				],
				participant: "item:puppy",
				role: "target",
			},
		}),
	);
	expect(target.operationIds).toHaveLength(1);
	const hydrated = toolJsonFn<GraphOperationReadResult>(
		await client.callTool({
			name: "graph_operations_json",
			arguments: {
				revision: target.revision,
				snapshotId: target.snapshotId,
				operationIds: target.operationIds,
			},
		}),
	);
	expect(hydrated.operations[0]).toMatchObject({
		kind: "merge",
		owner: "item:fawn",
		data: {
			target: {
				itemUid: "puppy",
			},
			result: "paired",
		},
	});
});
