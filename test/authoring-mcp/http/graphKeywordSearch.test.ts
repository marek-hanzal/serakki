import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { graphTextFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("finds Item keywords through direct and batch graph search with canonical relevance and fresh snapshots", async () => {
	const harness = await createMcpHarness();
	const base = createJobTestConfig();
	const config = {
		...base,
		meta: {
			...base.meta,
			id: "keyword-graph",
		},
		items: {
			...base.items,
			water: {
				...base.items.water!,
				keywords: "qazxalias8c61ekremen primacy",
			},
			tool: {
				...base.items.tool!,
				title: "primacy",
			},
		},
	};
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
	const descriptor = (await client.listTools()).tools.find(
		(tool) => tool.name === "graph_search",
	);
	expect(descriptor?.description).toContain("keywords");
	const query = {
		query: "qazxalias8c61ekremen",
		nodeKinds: [
			"item",
		],
	};
	const collection = await client.callTool({
		name: "item_collection",
		arguments: {
			query: query.query,
		},
	});
	expect(collection.content[0]).toMatchObject({
		text: expect.stringContaining("UID: water"),
	});
	const found = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: query,
		}),
	);
	expect(found.text).toContain("[item:water]");
	const batch = graphTextFn(
		await client.callTool({
			name: "graph_batch",
			arguments: {
				queries: [
					{
						id: "alias",
						query: {
							kind: "search",
							...query,
						},
					},
				],
			},
		}),
	);
	expect(batch.text).toContain("[item:water]");
	const exactTitle = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: {
				query: "primacy",
				nodeKinds: [
					"item",
				],
				limit: 2,
			},
		}),
	);
	expect(exactTitle.text.indexOf("[item:tool]")).toBeLessThan(
		exactTitle.text.indexOf("[item:water]"),
	);
	const exactUid = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: {
				query: "item:water",
				nodeKinds: [
					"item",
				],
				limit: 1,
			},
		}),
	);
	expect(exactUid.text).toContain("[item:water]");
	await Effect.runPromise(
		harness.repository.upsertItemFx({
			projectId: config.meta.id,
			expectedRevision: found.revision,
			item: {
				...config.items.water,
				keywords: "freshalias",
			},
		}),
	);
	const stale = await client.callTool({
		name: "graph_search",
		arguments: {
			...query,
			snapshotId: found.snapshotId,
		},
	});
	expect(stale.isError).toBe(true);
	const oldAlias = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: query,
		}),
	);
	expect(oldAlias.text).not.toContain("[item:water]");
	const newAlias = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: {
				query: "freshalias",
				nodeKinds: [
					"item",
				],
			},
		}),
	);
	expect(newAlias.text).toContain("[item:water]");
});
