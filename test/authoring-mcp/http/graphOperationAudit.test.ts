import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import type { GraphOperationReadResult } from "~/graph/type/GraphDiscoveryResult";
import { cleanupMcpHarnesses } from "./support/createMcpHarness";
import { createGraphDiscoveryFixtureFn, graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";

afterEach(cleanupMcpHarnesses);

it("shows Move distance and existing-instance semantics across direct and batch discovery", async () => {
	const { client, config, repository } = await createGraphDiscoveryFixtureFn();
	const project = await Effect.runPromise(repository.readProjectFx(config.meta.id));
	if (project === null) throw new Error("Missing project");
	const puppy = config.items.puppy!;
	await Effect.runPromise(
		repository.upsertItemFx({
			projectId: config.meta.id,
			expectedRevision: project.revision,
			item: {
				...puppy,
				interval: {
					intervalMs: 1000,
					enable: true,
					rules: [],
				},
				lines: (
					[
						"close",
						"near-close",
						"near",
						"far",
					] as const
				).map((distance, index) => ({
					...puppy.lines[0]!,
					uid: `wander-${index}`,
					title: `Wander ${distance}`,
					trigger: "clock-interval" as const,
					default: false,
					input: [],
					outcome: {
						set: [
							{
								weight: 1,
								rules: [],
								roll: [
									{
										type: "guaranteed" as const,
										outcome: [
											{
												type: "move" as const,
												distance,
												rules: [],
											},
										],
									},
								],
							},
						],
					},
				})),
			},
		}),
	);
	const queries = [
		{
			name: "graph_connections",
			arguments: {
				from: "item:puppy",
				kinds: [
					"move-outcome",
				],
			},
		},
		{
			name: "graph_traverse",
			arguments: {
				from: "item:puppy",
				kinds: [
					"move-outcome",
				],
			},
		},
		{
			name: "graph_operations",
			arguments: {
				participant: "item:puppy",
				role: "output",
				operationKinds: [
					"line",
				],
			},
		},
	] as const;
	for (const query of queries) {
		const result = graphTextFn(await client.callTool(query));
		for (const distance of [
			"close",
			"near-close",
			"near",
			"far",
		])
			expect(result.text).toContain(`distance=${distance}`);
		expect(result.text).toContain("moves existing instance; not production");
	}
	const batch = graphTextFn(
		await client.callTool({
			name: "graph_batch",
			arguments: {
				queries: [
					{
						id: "moves",
						query: {
							kind: "connections",
							from: "item:puppy",
							kinds: [
								"move-outcome",
							],
						},
					},
					{
						id: "outputs",
						query: {
							kind: "operations",
							participant: "item:puppy",
							role: "output",
							operationKinds: [
								"line",
							],
						},
					},
				],
			},
		}),
	);
	for (const distance of [
		"close",
		"near-close",
		"near",
		"far",
	])
		expect(batch.text).toContain(`distance=${distance}`);
	expect(batch.text).toContain("moves existing instance; not production");
});

it("admits operation search and scalar filters over MCP and roundtrips compact continuation and hydration references", async () => {
	const { client, config, repository } = await createGraphDiscoveryFixtureFn();
	const initial = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: {
				query: "item:puppy",
			},
		}),
	);
	const puppy = config.items.puppy!;
	await Effect.runPromise(
		repository.upsertItemFx({
			projectId: config.meta.id,
			expectedRevision: initial.revision,
			item: {
				...puppy,
				interval: {
					intervalMs: 1_000,
					enable: true,
					rules: [],
				},
				lines: [
					"Digest",
					"Digest Meal",
					"Plague Exposure",
				].map((title, index) => ({
					...puppy.lines[0]!,
					uid: `audit-line-${index}`,
					title,
					trigger: "clock-interval",
					show: false,
					enable: true,
					weight: 20,
				})),
			},
		}),
	);
	const query = {
		operationKinds: [
			"line",
		],
		search: {
			text: "Digest",
			scope: "title",
		},
		filter: {
			trigger: "clock-interval",
			show: false,
			enable: true,
			weight: {
				gt: 15,
			},
		},
		limit: 1,
	};
	const first = graphTextFn(
		await client.callTool({
			name: "graph_operations",
			arguments: query,
		}),
	);
	expect(first.operationIds).toHaveLength(1);
	expect(first.operationIds[0]!.length).toBeLessThan(48);
	expect(first.nextCursor).toBeDefined();
	expect(first.nextCursor!.length).toBeLessThan(64);
	const pins = {
		revision: first.revision,
		snapshotId: first.snapshotId,
	};
	const next = graphTextFn(
		await client.callTool({
			name: "graph_operations",
			arguments: {
				...query,
				...pins,
				cursor: first.nextCursor,
			},
		}),
	);
	expect(next.operationIds).toHaveLength(1);
	expect(next.operationIds).not.toEqual(first.operationIds);
	expect(next.nextCursor).toBeUndefined();
	const hydrated = toolJsonFn<GraphOperationReadResult>(
		await client.callTool({
			name: "graph_operations_json",
			arguments: {
				...pins,
				operationIds: [
					...first.operationIds,
					...next.operationIds,
				],
			},
		}),
	);
	expect(hydrated.issues).toEqual([]);
	expect(hydrated.operations.map((operation) => operation.data)).toMatchObject([
		{
			title: "Digest",
			trigger: "clock-interval",
			show: false,
			enable: true,
			weight: 20,
		},
		{
			title: "Digest Meal",
			trigger: "clock-interval",
			show: false,
			enable: true,
			weight: 20,
		},
	]);
	expect(
		(
			await client.callTool({
				name: "graph_operations",
				arguments: {
					...query,
					...pins,
					cursor: first.nextCursor,
					filter: {
						clock: false,
					},
				},
			})
		).isError,
	).toBe(true);
});

it("keeps participant match evidence local to each MCP batch section sharing the same operation", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const batch = graphTextFn(
		await client.callTool({
			name: "graph_batch",
			arguments: {
				queries: [
					{
						id: "input",
						query: {
							kind: "operations",
							operationKinds: [
								"line",
							],
							participant: "item:fawn",
							role: "input",
						},
					},
					{
						id: "owner",
						query: {
							kind: "operations",
							operationKinds: [
								"line",
							],
							participant: "item:puppy",
							role: "owner",
						},
					},
				],
			},
		}),
	);
	const [, input, owner] = batch.text.split(/^Query: /m);
	expect(batch.operationIds).toHaveLength(1);
	expect(input).toContain("input: Fawn [item:fawn] ×1");
	expect(input).toContain("mode=consume");
	expect(input).toContain("distance=far");
	expect(owner).toContain("owner: Beagle Puppy [item:puppy]");
	expect(owner).not.toContain("input:");
	expect(batch.text).not.toContain("edgeId=");
});
