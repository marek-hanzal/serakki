import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { configFn, itemFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import { createGraphDiscoveryFixtureFn, graphTextFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("binds HTTP graph snapshots to the active project and rejects cleared or deleted contexts", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	for (const projectId of [
		"graph-first",
		"graph-second",
	]) {
		const config = configFn({
			water: itemFn("water", {
				title: projectId,
			}),
		});
		await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				resources: [],
				config: {
					...config,
					meta: {
						...config.meta,
						id: projectId,
					},
				},
			}),
		);
	}
	ownership.setProjectContextFn("graph-first");
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const query = {
		query: "item:water",
	};
	const first = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: query,
		}),
	);
	expect(first.projectId).toBe("graph-first");
	expect(first.text).toContain("graph-first [item:water]");
	ownership.setProjectContextFn("graph-second");
	const second = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: query,
		}),
	);
	expect(second.projectId).toBe("graph-second");
	expect(second.text).toContain("graph-second [item:water]");
	expect(
		(
			await client.callTool({
				name: "graph_search",
				arguments: {
					...query,
					snapshotId: first.snapshotId,
				},
			})
		).isError,
	).toBe(true);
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

it("restarts all paged graph tools from MCP after writes and same-revision Refresh", async () => {
	const { client, config, repository } = await createGraphDiscoveryFixtureFn();
	const calls = [
		{
			name: "graph_connections",
			arguments: {
				from: "item:puppy",
				direction: "both",
				kinds: [
					"line-material",
					"interaction-selector",
				],
				limit: 1,
			},
		},
		{
			name: "graph_operations",
			arguments: {
				owner: "item:puppy",
				aggregate: {
					mode: "group",
					by: "kind",
				},
				limit: 1,
			},
		},
		{
			name: "graph_audit",
			arguments: {
				audit: "no-producer",
				itemUids: [
					"puppy",
					"fawn",
				],
				limit: 1,
			},
		},
	];
	const toolCall = {
		name: P.string,
		arguments: P.record(P.string, P.unknown),
	};
	const readPage = async (request: { name: string; arguments: Record<string, unknown> }) => {
		const response = await client.callTool(request);
		const page = graphTextFn(response);
		if (
			!isMatching(
				{
					continue: toolCall,
				},
				response.structuredContent,
			)
		)
			throw new Error(`Missing Continue for ${request.name}.`);
		return {
			page,
			continuation: response.structuredContent.continue,
		};
	};
	const restartPage = async ({ page, continuation }: Awaited<ReturnType<typeof readPage>>) => {
		const stale = await client.callTool(continuation);
		expect(stale.isError).toBe(true);
		if (
			!isMatching(
				{
					code: "STALE_GRAPH_SNAPSHOT",
					restart: toolCall,
				},
				stale.structuredContent,
			)
		)
			throw new Error(`Missing stale graph Restart for ${continuation.name}.`);
		const { restart } = stale.structuredContent;
		const {
			cursor: _cursor,
			revision: _revision,
			snapshotId: _snapshotId,
			...filters
		} = continuation.arguments;
		expect(restart).toEqual({
			name: continuation.name,
			arguments: filters,
		});
		expect(stale.content).toEqual([
			{
				type: "text",
				text: expect.stringContaining(
					`\nRestart: ${restart.name}(${JSON.stringify(restart.arguments)})`,
				),
			},
		]);
		const fresh = await readPage(restart);
		expect(fresh.page.snapshotId).not.toBe(page.snapshotId);
		expect(fresh.continuation.arguments).toMatchObject({
			...filters,
			revision: fresh.page.revision,
			snapshotId: fresh.page.snapshotId,
		});
		return fresh;
	};

	const beforeWrite = await Promise.all(calls.map(readPage));
	const written = await client.callTool({
		name: "rename_item",
		arguments: {
			itemUid: "puppy",
			title: "Renamed Puppy",
			token: await readMcpProjectTokenFn(client),
		},
	});
	expect(written.isError).not.toBe(true);
	const beforeRefresh = await Promise.all(beforeWrite.map(restartPage));
	expect(beforeRefresh[0]?.page.revision).not.toBe(beforeWrite[0]?.page.revision);

	await Effect.runPromise(repository.awaitIdleFx);
	const root = await Effect.runPromise(repository.readProjectRootFx(config.meta.id));
	if (root === null) throw new Error("Missing graph fixture project root.");
	const path = join(root, "project.json");
	const source = ProjectSchema.parse(JSON.parse(await readFile(path, "utf8")));
	const puppy = source.config.items.puppy;
	if (puppy === undefined) throw new Error("Missing graph fixture Item.");
	puppy.title = "Puppy after external edit";
	await writeFile(path, JSON.stringify(source));
	const { project: refreshed } = await Effect.runPromise(
		repository.refreshProjectFx(config.meta.id),
	);
	expect(refreshed.revision).toBe(beforeRefresh[0]?.page.revision);
	const afterRefresh = await Promise.all(beforeRefresh.map(restartPage));
	for (const { page } of afterRefresh) expect(page.revision).toBe(refreshed.revision);
});
