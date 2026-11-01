import { Effect } from "effect";

import { afterEach, expect, it } from "vitest";
import type { GraphOperationReadResult } from "~/graph/type/GraphOperationReadResult";
import { cleanupMcpHarnesses } from "./support/createMcpHarness";
import { createGraphDiscoveryFixtureFn, graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";

afterEach(cleanupMcpHarnesses);

it("hydrates only selected canonical operations and rejects a revision changed since discovery", async () => {
	const { client, config, repository } = await createGraphDiscoveryFixtureFn();
	const discovery = graphTextFn(
		await client.callTool({
			name: "graph_operations",
			arguments: {
				owner: "item:puppy",
			},
		}),
	);
	const mergeId = /- merge:.*operationId=(\S+)/.exec(discovery.text)![1]!;
	const lineId = /- line:.*operationId=(\S+)/.exec(discovery.text)![1]!;
	expect(discovery.lineUids).toContain(config.items.puppy!.lines[0]!.uid);
	const pinned = {
		revision: discovery.revision,
		snapshotId: discovery.snapshotId,
	};
	const hydrated = toolJsonFn<GraphOperationReadResult>(
		await client.callTool({
			name: "graph_operations_json",
			arguments: {
				...pinned,
				operationIds: [
					mergeId,
					lineId,
					mergeId,
					"absent-operation",
				],
			},
		}),
	);
	expect(hydrated.revision).toBe(discovery.revision);
	expect(hydrated.snapshotId).toBe(discovery.snapshotId);
	expect(hydrated.operations.map(({ id }) => id)).toEqual([
		mergeId,
		lineId,
	]);
	expect(hydrated.operations[0]).toMatchObject({
		kind: "merge",
		data: expect.objectContaining({
			uid: expect.any(String),
			on: "dragged",
		}),
	});
	expect(
		config.items.puppy!.merge!.some(
			({ uid }) =>
				hydrated.operations[0].kind === "merge" && hydrated.operations[0].data.uid === uid,
		),
	).toBe(true);
	expect(hydrated.operations[1]).toMatchObject({
		kind: "line",
		data: config.items.puppy!.lines[0],
	});
	expect(hydrated.issues).toEqual([
		{
			operationId: "absent-operation",
			reason: "missing-operation",
		},
	]);
	await Effect.runPromise(
		repository.upsertItemFx({
			projectId: config.meta.id,
			expectedRevision: discovery.revision,
			item: {
				...config.items.puppy!,
				merge: [
					config.items.puppy!.merge![1]!,
					config.items.puppy!.merge![0]!,
				],
			},
		}),
	);
	expect(
		(
			await client.callTool({
				name: "graph_operations_json",
				arguments: {
					...pinned,
					operationIds: [
						mergeId,
					],
				},
			})
		).isError,
	).toBe(true);
});
