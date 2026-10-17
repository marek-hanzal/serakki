import * as cloning from "~/project-authoring/fn/cloneProjectFn";
import * as serialization from "~/game-config/fn/serializeGameConfigFn";
import datascript from "datascript";
import { Effect } from "effect";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { graphTextFn } from "./graphQuery.test/fixture";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanupMcpHarnesses();
});

it("refreshes graph results after writes and project switches, rejecting stale revisions", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const config = createJobTestConfig();
	for (const id of [
		"graph-first",
		"graph-second",
	])
		await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				resources: jobTestResources,
				config: {
					...config,
					meta: {
						...config.meta,
						id,
					},
					items: {
						...config.items,
						water: {
							...config.items.water!,
							title: id,
						},
					},
				},
			}),
		);
	ownership.setProjectContextFn("graph-first");
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const query = {
		query: "item:water",
	};
	const clone = vi.spyOn(cloning, "cloneProjectFn");
	const encode = vi.spyOn(serialization, "encodeGameConfigJsonFn");
	const init = vi.spyOn(datascript, "init_db");
	const warm = await Promise.all(
		Array.from(
			{
				length: 3,
			},
			() =>
				client.callTool({
					name: "graph_search",
					arguments: query,
				}),
		),
	);
	expect(clone).toHaveBeenCalledTimes(1);
	expect(encode).toHaveBeenCalledTimes(1);
	expect(init).toHaveBeenCalledTimes(1);
	const first = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: query,
		}),
	);
	expect(first.text).toContain("graph-first [item:water]");
	for (const reply of warm) expect(graphTextFn(reply)).toEqual(first);
	expect(clone).toHaveBeenCalledTimes(1);
	expect(encode).toHaveBeenCalledTimes(1);
	await Effect.runPromise(repository.refreshProjectFx("graph-first"));
	const rematerialized = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: query,
		}),
	);
	expect(rematerialized.snapshotId).toBe(first.snapshotId);
	expect(init).toHaveBeenCalledTimes(1);
	await Effect.runPromise(
		repository.upsertItemFx({
			projectId: "graph-first",
			expectedRevision: first.revision,
			item: {
				...config.items.water!,
				title: "Changed",
			},
		}),
	);
	expect(
		(
			await client.callTool({
				name: "graph_search",
				arguments: {
					...query,
					revision: first.revision,
				},
			})
		).isError,
	).toBe(true);
	const changed = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: query,
		}),
	);
	expect(changed.revision).toBeGreaterThan(first.revision);
	expect(changed.text).toContain("Changed [item:water]");
	const root = await Effect.runPromise(repository.readProjectRootFx("graph-first"));
	if (root === null) throw new Error("Missing fixture project root.");
	await Effect.runPromise(repository.awaitIdleFx);
	const waterPath = join(root, "project.json");
	const file = JSON.parse(await readFile(waterPath, "utf8"));
	file.config.items.water.title = "Reloaded without marker change";
	await writeFile(waterPath, JSON.stringify(file));
	await Effect.runPromise(repository.refreshProjectFx("graph-first"));
	const refreshed = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: query,
		}),
	);
	expect(refreshed.revision).toBe(changed.revision);
	expect(refreshed.snapshotId).not.toBe(changed.snapshotId);
	expect(refreshed.text).toContain("Reloaded without marker change [item:water]");
	expect(
		(
			await client.callTool({
				name: "graph_search",
				arguments: {
					...query,
					snapshotId: changed.snapshotId,
				},
			})
		).isError,
	).toBe(true);
	ownership.setProjectContextFn("graph-second");
	const second = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: query,
		}),
	);
	expect(second.projectId).toBe("graph-second");
	expect(second.text).toContain("graph-second [item:water]");
	ownership.clearProjectContextFn("graph-second");
	expect(
		(
			await client.callTool({
				name: "graph_search",
				arguments: query,
			})
		).isError,
	).toBe(true);
	ownership.setProjectContextFn("graph-second");
	await Effect.runPromise(repository.deleteProjectFx("graph-second"));
	expect(
		(
			await client.callTool({
				name: "graph_search",
				arguments: query,
			})
		).isError,
	).toBe(true);
});

it("admits only bounded graph requests and exposes discovery without project context", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const schema = await client.callTool({
		name: "graph_schema_json",
		arguments: {},
	});
	expect(schema.isError).not.toBe(true);
	const content = schema.content[0];
	if (content?.type !== "text") throw new Error("Expected graph schema JSON.");
	const discovery = z
		.object({
			querySchema: z.object({
				oneOf: z.array(
					z.object({
						properties: z.record(z.string(), z.unknown()),
					}),
				),
			}),
			batchSchema: z.object({
				properties: z.object({
					queries: z.object({
						maxItems: z.number(),
					}),
				}),
			}),
			operationReadSchema: z.object({
				required: z.array(z.string()),
			}),
		})
		.parse(JSON.parse(content.text));
	const variants = discovery.querySchema.oneOf;
	expect(variants).toHaveLength(7);
	const operations = variants.find(
		({ properties }) =>
			z
				.object({
					const: z.string(),
				})
				.parse(properties.kind).const === "operations",
	)!;
	expect(operations.properties).toHaveProperty("maxExpansions");
	expect(operations.properties).not.toHaveProperty("detail");
	expect(discovery.batchSchema.properties.queries.maxItems).toBe(8);
	expect(discovery.operationReadSchema.required).toEqual(
		expect.arrayContaining([
			"revision",
			"snapshotId",
			"operationIds",
		]),
	);
	const noProject = await client.callTool({
		name: "graph_search",
		arguments: {
			query: "item:water",
		},
	});
	expect(noProject.isError).toBe(true);
	const config = createJobTestConfig();
	await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			resources: [],
			config,
		}),
	);
	ownership.setProjectContextFn(config.meta.id);
	for (const request of [
		{
			name: "graph_search",
			arguments: {
				query: "item:water",
				detail: "full",
			},
		},
		{
			name: "graph_path",
			arguments: {
				from: "item:water",
			},
		},
		{
			name: "graph_connections",
			arguments: {
				from: "item:water",
				limit: 201,
			},
		},
		{
			name: "graph_traverse",
			arguments: {
				from: "item:water",
				maxDepth: 13,
			},
		},
		{
			name: "graph_traverse",
			arguments: {
				from: "item:water",
				maxDepth: 2,
			},
		},
		{
			name: "graph_traverse",
			arguments: {
				from: "item:water",
				maxExpansions: 100001,
			},
		},
		{
			name: "graph_connections",
			arguments: {
				from: "item:water",
				query: "[:find ?x :where [?x]]",
			},
		},
	])
		expect((await client.callTool(request)).isError).toBe(true);
	const limited = graphTextFn(
		await client.callTool({
			name: "graph_connections",
			arguments: {
				from: "item:forge",
				direction: "in",
				limit: 1,
			},
		}),
	);
	expect(limited.text).toMatch(/truncated: true/);
	expect(limited.text).toMatch(/Reasons:.*limit/);
	expect(limited.text.split("\n").filter((line) => line.startsWith("- "))).toHaveLength(1);
});
