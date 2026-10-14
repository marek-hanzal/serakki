import { Effect } from "effect";
import { createTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";
import { afterEach, expect, it } from "vitest";
import { configFn, itemFn, lineFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import { graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("exposes Inventory initialization through public structural graph queries without inventing production", async () => {
	const space = {
		type: "inventory",
		templateUid: "T",
	};
	const config = configFn(
		{
			Crate: itemFn("Crate", {
				lines: [
					lineFn("Enter", {
						outcome: [
							{
								rules: [],
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "space",
												space,
												rules: [],
											},
										],
									},
								],
							},
						],
					}),
				],
				merge: [
					{
						action: "space",
						effect: "keep",
						space,
					},
				],
			}),
			Source: itemFn("Source"),
		},
		{
			templates: [
				{
					uid: "T",
					title: "T",
					width: 3,
					height: 3,
					board: [
						{
							itemUid: "Source",
							x: 0,
							y: 0,
						},
						{
							itemUid: "Source",
							x: 2,
							y: 2,
						},
					],
				},
			],
		},
	);
	const { ownership, port, repository } = await createMcpHarness();
	await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: [
				{
					uid: "art",
					type: "artwork",
					bytes: createTestAvifBytes(),
				},
			],
		}),
	);
	ownership.setProjectContextFn(config.meta.id);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const schema = toolJsonFn<{
		edgeKinds: Record<string, string>;
	}>(
		await client.callTool({
			name: "graph_schema_json",
			arguments: {},
		}),
	);
	expect(schema.edgeKinds["inventory-template"]).toContain("initialization template");
	const recipe = "space:inventory:T";
	const connections = graphTextFn(
		await client.callTool({
			name: "graph_connections",
			arguments: {
				from: recipe,
				direction: "out",
				kinds: [
					"inventory-template",
				],
			},
		}),
	);
	expect(connections.text).toContain("--inventory-template-->");
	expect(connections.text).toContain("template:T");
	expect(connections.text).toContain("owner=Crate [item:Crate]");
	const reverse = graphTextFn(
		await client.callTool({
			name: "graph_connections",
			arguments: {
				from: "template:T",
				direction: "in",
				kinds: [
					"inventory-template",
				],
			},
		}),
	);
	expect(reverse.text).toContain("--inventory-template-->");
	expect(reverse.text).toContain(recipe);
	const path = graphTextFn(
		await client.callTool({
			name: "graph_path",
			arguments: {
				from: "item:Crate",
				to: "item:Source",
				direction: "out",
				maxDepth: 5,
				kinds: [
					"space-outcome",
					"merge-space",
					"inventory-template",
					"template-item",
				],
			},
		}),
	);
	expect(path.text).toContain("Path 1:");
	expect(path.text).toContain("x=0; y=0");
	expect(path.text).toContain("x=2; y=2");
	const bounded = graphTextFn(
		await client.callTool({
			name: "graph_path",
			arguments: {
				from: "item:Crate",
				to: "item:Source",
				direction: "out",
				maxDepth: 2,
			},
		}),
	);
	expect(bounded.text).toContain("Status: unknown; truncated: true");
	const traverse = graphTextFn(
		await client.callTool({
			name: "graph_traverse",
			arguments: {
				from: "item:Crate",
				direction: "out",
				maxDepth: 3,
				kinds: [
					"space-outcome",
					"merge-space",
					"inventory-template",
					"template-item",
				],
			},
		}),
	);
	expect(traverse.text).toContain("--inventory-template-->");
	const batch = graphTextFn(
		await client.callTool({
			name: "graph_batch",
			arguments: {
				queries: [
					{
						id: "recipe",
						query: {
							kind: "connections",
							from: recipe,
							direction: "out",
							kinds: [
								"inventory-template",
							],
						},
					},
					{
						id: "source",
						query: {
							kind: "path",
							from: "item:Crate",
							to: "item:Source",
							direction: "out",
							maxDepth: 5,
						},
					},
				],
			},
		}),
	);
	expect(batch.snapshotId).toBe(path.snapshotId);
	expect(batch.text).toContain("Query: recipe");
	expect(batch.text).toContain("Query: source");
	expect(batch.text).toContain("--inventory-template-->");
	const flow = graphTextFn(
		await client.callTool({
			name: "graph_flow",
			arguments: {
				from: "item:Crate",
				to: "item:Source",
			},
		}),
	);
	expect(flow.text).toContain("Status: no; truncated: false");
	await Effect.runPromise(
		repository.upsertItemFx({
			projectId: config.meta.id,
			expectedRevision: path.revision,
			item: {
				...config.items.Crate!,
				title: "New Crate",
			},
		}),
	);
	expect(
		(
			await client.callTool({
				name: "graph_path",
				arguments: {
					from: "item:Crate",
					to: "item:Source",
					revision: path.revision,
					snapshotId: path.snapshotId,
				},
			})
		).isError,
	).toBe(true);
});
