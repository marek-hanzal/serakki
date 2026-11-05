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
	const interactionId = /- interaction:.*operationId=(\S+)/.exec(discovery.text)![1]!;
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
					interactionId,
					lineId,
					interactionId,
					"absent-operation",
				],
			},
		}),
	);
	expect(hydrated.revision).toBe(discovery.revision);
	expect(hydrated.snapshotId).toBe(discovery.snapshotId);
	expect(hydrated.operations.map(({ id }) => id)).toEqual([
		interactionId,
		lineId,
	]);
	expect(hydrated.operations[0]).toMatchObject({
		kind: "interaction",
		data: expect.objectContaining({
			uid: expect.any(String),
			on: "apply",
		}),
	});
	expect(
		config.items.puppy!.interactions!.some(
			({ uid }) =>
				hydrated.operations[0].kind === "interaction" &&
				hydrated.operations[0].data.uid === uid,
		),
	).toBe(true);
	expect(hydrated.operations[1]).toMatchObject({
		kind: "line",
		data: config.items.puppy!.production!.lines[0].line,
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
				interactions: [
					config.items.puppy!.interactions![1]!,
					config.items.puppy!.interactions![0]!,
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
						interactionId,
					],
				},
			})
		).isError,
	).toBe(true);
});
