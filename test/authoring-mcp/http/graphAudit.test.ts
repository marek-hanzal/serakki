import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	connectMcpClient,
} from "./support/createMcpHarness";
import { graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";
import { auditProjectFn } from "~test/graph/fx/graphAudit.test/fixtures";

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanupMcpHarnesses();
});

it("serves audits, frozen pages and mixed graph batches through the registered MCP boundary", async () => {
	const harness = await createMcpHarness();
	const project = auditProjectFn();
	requireConfigItem(project.config, "factory").lines[0].enable = false;
	await Effect.runPromise(
		harness.repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: serializeGameConfigFn(project.config),
			resources: [],
		}),
	);
	harness.ownership.setProjectContextFn(project.config.meta.id);
	await Effect.runPromise(harness.ownership.startLocalFx);
	const client = await connectMcpClient(harness.port);
	const first = graphTextFn(
		await client.callTool({
			name: "graph_audit",
			arguments: {
				audit: "dangling",
				limit: 1,
			},
		}),
	);
	expect(first.nextCursor).toBeDefined();
	const next = graphTextFn(
		await client.callTool({
			name: "graph_audit",
			arguments: {
				audit: "dangling",
				limit: 1,
				cursor: first.nextCursor,
				revision: first.revision,
				snapshotId: first.snapshotId,
			},
		}),
	);
	expect(next.text).toContain("forgottenOther [item:forgottenOther]");
	expect(next.nextCursor).toBeUndefined();
	const readSpy = vi.spyOn(harness.repository, "readProjectSnapshotFx");
	const batch = graphTextFn(
		await client.callTool({
			name: "graph_batch",
			arguments: {
				queries: [
					{
						id: "finished",
						query: {
							kind: "audit",
							audit: "dangling",
							itemUids: [
								"forgotten",
							],
						},
					},
					{
						id: "operations",
						query: {
							kind: "operations",
							owner: "item:middle",
						},
					},
				],
			},
		}),
	);
	expect(readSpy).toHaveBeenCalledTimes(1);
	const [, finished, operations] = batch.text.split(/^Query: /m);
	expect(finished).toContain("forgotten [item:forgotten]");
	expect(operations).toContain("middle [item:middle]");
	const usage = graphTextFn(
		await client.callTool({
			name: "graph_audit",
			arguments: {
				audit: "no-usage",
			},
		}),
	);
	expect(usage.operationIds.length).toBeGreaterThan(0);
	const hydrated = toolJsonFn<{
		operations: {
			id: string;
			data: {
				enable?: boolean;
			};
		}[];
	}>(
		await client.callTool({
			name: "graph_operations_json",
			arguments: {
				operationIds: usage.operationIds,
				revision: usage.revision,
				snapshotId: usage.snapshotId,
			},
		}),
	);
	expect(hydrated.operations.map((operation) => operation.id).sort()).toEqual(
		[
			...usage.operationIds,
		].sort(),
	);
});
