import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, assert, expect, it } from "vitest";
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

it("restarts all paged graph tools after writes, same-revision Refresh and cursor eviction", async () => {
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
	const restartPage = async (
		{ page, continuation }: Awaited<ReturnType<typeof readPage>>,
		code: "STALE_GRAPH_SNAPSHOT" | "GRAPH_CURSOR_EXPIRED" = "STALE_GRAPH_SNAPSHOT",
	) => {
		const { cursor, ...pinnedFilters } = continuation.arguments;
		const { revision, snapshotId, ...filters } = pinnedFilters;
		const request =
			code === "GRAPH_CURSOR_EXPIRED"
				? {
						name: continuation.name,
						arguments: {
							...filters,
							cursor,
						},
					}
				: continuation;
		const stale = await client.callTool(request);
		expect(stale.isError).toBe(true);
		if (
			!isMatching(
				{
					code,
					restart: toolCall,
				},
				stale.structuredContent,
			)
		)
			throw new Error(`Missing ${code} Restart for ${continuation.name}.`);
		const { restart } = stale.structuredContent;
		expect(stale.structuredContent.code).toBe(code);
		expect(restart).toEqual({
			name: continuation.name,
			arguments: code === "GRAPH_CURSOR_EXPIRED" ? pinnedFilters : filters,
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
		if (code === "GRAPH_CURSOR_EXPIRED") {
			expect(fresh.page.snapshotId).toBe(snapshotId);
			expect(fresh.page.revision).toBe(revision);
		} else {
			expect(fresh.page.snapshotId).not.toBe(page.snapshotId);
		}
		expect(fresh.continuation.arguments).toMatchObject({
			...filters,
			revision: fresh.page.revision,
			snapshotId: fresh.page.snapshotId,
		});
		return {
			...fresh,
			restart,
		};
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
	const beforeRefresh = await Promise.all(beforeWrite.map((page) => restartPage(page)));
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
	const afterRefresh = await Promise.all(beforeRefresh.map((page) => restartPage(page)));
	for (const { page } of afterRefresh) expect(page.revision).toBe(refreshed.revision);

	const [connections] = afterRefresh;
	assert.isDefined(connections);
	const mismatch = await client.callTool({
		...connections.continuation,
		arguments: {
			...connections.continuation.arguments,
			direction: "out",
		},
	});
	expect(mismatch.isError).toBe(true);
	expect(mismatch.structuredContent).toBeUndefined();

	// Each admitted subquery issues a new cursor, so 128 batches fill the 1,024-entry FIFO.
	const { snapshotId } = connections.page;
	const queries = Array.from(
		{
			length: 8,
		},
		(_, index) => ({
			id: `page-${index}`,
			query: {
				kind: "operations",
				limit: 1,
			},
		}),
	);
	for (let index = 0; index < 128; index++) {
		const issued = await client.callTool({
			name: "graph_batch",
			arguments: {
				snapshotId,
				queries,
			},
		});
		assert(
			isMatching(
				{
					queries: P.array({
						continue: toolCall,
					}),
				},
				issued.structuredContent,
			),
		);
		expect(issued.structuredContent.queries).toHaveLength(8);
	}

	const afterEviction = await Promise.all(
		afterRefresh.map((page) => restartPage(page, "GRAPH_CURSOR_EXPIRED")),
	);
	const {
		cursor,
		revision,
		snapshotId: _snapshotId,
		...filters
	} = connections.continuation.arguments;
	const mixed = await client.callTool({
		name: "graph_batch",
		arguments: {
			snapshotId,
			queries: [
				{
					id: "expired",
					query: {
						kind: "connections",
						...filters,
						cursor,
					},
				},
				{
					id: "fresh",
					query: {
						kind: "connections",
						...filters,
					},
				},
			],
		},
	});
	const mixedPage = graphTextFn(mixed);
	const navigation = mixed.structuredContent;
	assert(
		isMatching(
			{
				queries: [
					{
						id: "expired",
						code: "GRAPH_CURSOR_EXPIRED",
						restart: toolCall,
					},
					{
						id: "fresh",
						continue: toolCall,
					},
				],
			},
			navigation,
		),
	);
	const { restart } = navigation.queries[0];
	expect(restart).toEqual({
		name: "graph_connections",
		arguments: {
			...filters,
			revision,
			snapshotId,
		},
	});
	expect(mixedPage.text).toContain('Restart ["expired"]: graph_connections(');
	expect(graphTextFn(await client.callTool(restart)).snapshotId).toBe(snapshotId);

	await Effect.runPromise(repository.awaitIdleFx);
	puppy.title = "Puppy after cursor recovery";
	await writeFile(path, JSON.stringify(source));
	const { project: replaced } = await Effect.runPromise(
		repository.refreshProjectFx(config.meta.id),
	);
	expect(replaced.revision).toBe(refreshed.revision);
	for (const { restart } of afterEviction) {
		const stale = await client.callTool(restart);
		expect(stale.isError).toBe(true);
		expect(stale.structuredContent).toMatchObject({
			code: "STALE_GRAPH_SNAPSHOT",
		});
	}
}, 20000);

it("recovers stale focused and batch discovery while requiring fresh operation references", async () => {
	const { client, config, repository } = await createGraphDiscoveryFixtureFn();
	const call = {
		name: P.string,
		arguments: P.record(P.string, P.unknown),
	};
	const recovery = {
		code: "STALE_GRAPH_SNAPSHOT",
		restart: call,
	} as const;
	const readRestartFn = (result: Awaited<ReturnType<typeof client.callTool>>) => {
		expect(result.isError).toBe(true);
		const details = result.structuredContent;
		assert(isMatching(recovery, details));
		expect(result.content).toEqual([
			{
				type: "text",
				text: expect.stringContaining(`\nRestart: ${details.restart.name}(`),
			},
		]);
		return details.restart;
	};

	const connections = await client.callTool({
		name: "graph_connections",
		arguments: {
			from: "item:puppy",
			limit: 1,
			direction: "both",
		},
	});
	const old = graphTextFn(connections);
	const pins = {
		revision: old.revision,
		snapshotId: old.snapshotId,
	};
	const navigation = connections.structuredContent;
	assert(
		isMatching(
			{
				continue: call,
			},
			navigation,
		),
	);
	const {
		cursor: _cursor,
		revision: _revision,
		snapshotId: _snapshotId,
		...filters
	} = navigation.continue.arguments;
	const listing = await client.callTool({
		name: "graph_operations",
		arguments: {
			limit: 1,
			...pins,
		},
	});
	const operation = listing.structuredContent;
	assert(
		isMatching(
			{
				read: call,
			},
			operation,
		),
	);
	expect(operation.read.name).toBe("graph_operations_json");

	await Effect.runPromise(repository.awaitIdleFx);
	const root = await Effect.runPromise(repository.readProjectRootFx(config.meta.id));
	assert.isNotNull(root);
	const path = join(root, "project.json");
	const source = ProjectSchema.parse(JSON.parse(await readFile(path, "utf8")));
	const puppy = source.config.items.puppy;
	assert.isDefined(puppy);
	puppy.title = "Puppy after batch refresh";
	await writeFile(path, JSON.stringify(source));
	const { project } = await Effect.runPromise(repository.refreshProjectFx(config.meta.id));
	expect(project.revision).toBe(old.revision);

	const focused = [
		{
			name: "graph_search",
			arguments: {
				query: "puppy",
				nodeKinds: [
					"item",
				],
				limit: 2,
			},
		},
		{
			name: "graph_path",
			arguments: {
				from: "item:fawn",
				to: "item:puppy",
				direction: "out",
				maxDepth: 2,
				limit: 1,
			},
		},
		{
			name: "graph_flow",
			arguments: {
				from: "item:fawn",
				to: "item:paired",
				operationKinds: [
					"line",
				],
				maxDepth: 2,
				limit: 2,
			},
		},
		{
			name: "graph_traverse",
			arguments: {
				from: "item:puppy",
				kinds: [
					"line-material",
				],
				maxDepth: 2,
				limit: 3,
			},
		},
	];
	for (const request of focused) {
		const restart = readRestartFn(
			await client.callTool({
				...request,
				arguments: {
					...request.arguments,
					...pins,
				},
			}),
		);
		expect(restart).toMatchObject(request);
		expect(restart.arguments).not.toHaveProperty("revision");
		expect(restart.arguments).not.toHaveProperty("snapshotId");
		const fresh = graphTextFn(await client.callTool(restart));
		expect(fresh.revision).toBe(old.revision);
		expect(fresh.snapshotId).not.toBe(old.snapshotId);
	}

	const search = {
		id: "puppies",
		query: {
			kind: "search",
			query: "puppy",
			limit: 2,
		},
	};
	const page = {
		id: "page",
		query: {
			kind: "connections",
			...navigation.continue.arguments,
		},
	};
	const invalid = {
		id: "invalid",
		query: {
			kind: "search",
			query: "puppy",
			snapshotId: 123,
		},
	};
	const queries = [
		page,
		search,
		invalid,
	];
	const restartBatch = readRestartFn(
		await client.callTool({
			name: "graph_batch",
			arguments: {
				queries,
				...pins,
			},
		}),
	);
	expect(restartBatch).toEqual({
		name: "graph_batch",
		arguments: {
			queries: [
				{
					id: page.id,
					query: {
						kind: "connections",
						...filters,
					},
				},
				search,
				invalid,
			],
		},
	});
	const freshBatch = graphTextFn(await client.callTool(restartBatch));
	expect(freshBatch.snapshotId).not.toBe(old.snapshotId);
	expect(freshBatch.text).toContain("Puppy after batch refresh");
	expect(freshBatch.text).toContain("Error: invalid-query");

	const mixed = await client.callTool({
		name: "graph_batch",
		arguments: {
			queries,
		},
	});
	const mixedPage = graphTextFn(mixed);
	const mixedNavigation = mixed.structuredContent;
	assert(
		isMatching(
			{
				queries: [
					{
						id: "page",
						...recovery,
					},
					{
						id: "puppies",
						reads: P.array(call),
					},
					{
						id: "invalid",
						status: "unknown",
						error: {
							reason: "invalid-query",
						},
					},
				],
			},
			mixedNavigation,
		),
	);
	const [stalePage] = mixedNavigation.queries;
	expect(stalePage.restart).toEqual({
		name: "graph_connections",
		arguments: filters,
	});
	expect(mixedPage.text).toContain('Restart ["page"]: graph_connections(');
	expect(mixedPage.text).toContain("Puppy after batch refresh");
	expect(graphTextFn(await client.callTool(stalePage.restart)).snapshotId).toBe(
		mixedPage.snapshotId,
	);

	const staleOperation = await client.callTool(operation.read);
	expect(staleOperation.isError).toBe(true);
	expect(staleOperation.structuredContent).toEqual({
		code: "STALE_GRAPH_SNAPSHOT",
	});
	expect(staleOperation.content).toEqual([
		{
			type: "text",
			text: expect.stringContaining(
				"Run graph discovery again to obtain current operation IDs",
			),
		},
	]);
});

it("recovers unknown graph nodes with exact identities and callable snapshot-pinned search", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const missing = "item:pupppy";
	const connection = {
		name: "graph_connections",
		arguments: {
			from: missing,
		},
	};
	const initial = await client.callTool(connection);
	expect(initial.isError).toBe(true);
	const discovery = initial.structuredContent;
	const searchCall = {
		name: "graph_search",
		arguments: {
			query: "pupppy",
			nodeKinds: [
				"item",
			],
			limit: 3,
			revision: P.number,
			snapshotId: P.string,
		},
	} as const;
	assert(
		isMatching(
			{
				code: "GRAPH_NODE_NOT_FOUND",
				missingNodeIds: [
					missing,
				],
				reads: [
					searchCall,
				],
			},
			discovery,
		),
	);
	const [search] = discovery.reads;
	expect(initial.content).toEqual([
		{
			type: "text",
			text: expect.stringContaining(
				`\nSearch: graph_search(${JSON.stringify(search.arguments)})`,
			),
		},
	]);

	for (const request of [
		{
			name: "graph_operations",
			arguments: {
				owner: missing,
			},
		},
		{
			name: "graph_path",
			arguments: {
				from: "item:fawn",
				to: missing,
			},
		},
		{
			name: "graph_flow",
			arguments: {
				from: missing,
				to: "item:paired",
			},
		},
		{
			name: "graph_traverse",
			arguments: {
				from: missing,
			},
		},
		{
			name: "graph_audit",
			arguments: {
				audit: "no-producer",
				itemUids: [
					"pupppy",
				],
			},
		},
	]) {
		const result = await client.callTool(request);
		expect(result.isError, request.name).toBe(true);
		expect(result.structuredContent, request.name).toEqual(discovery);
	}

	const audit = await client.callTool({
		name: "graph_audit",
		arguments: {
			audit: "no-producer",
			itemUids: [
				"pupppy",
				"fawwn",
				"pupppy",
			],
		},
	});
	expect(audit.isError).toBe(true);
	expect(audit.structuredContent).toMatchObject({
		missingNodeIds: [
			missing,
			"item:fawwn",
		],
		reads: [
			search,
			{
				name: "graph_search",
				arguments: {
					query: "fawwn",
					nodeKinds: [
						"item",
					],
				},
			},
		],
	});

	const batch = await client.callTool({
		name: "graph_batch",
		arguments: {
			queries: [
				{
					id: "unknown",
					query: {
						kind: "connections",
						...connection.arguments,
					},
				},
				{
					id: "sibling",
					query: {
						kind: "search",
						query: "puppy",
						limit: 1,
					},
				},
			],
		},
	});
	expect(graphTextFn(batch).text).toContain('Search ["unknown"]: graph_search(');
	expect(batch.structuredContent).toMatchObject({
		queries: [
			{
				id: "unknown",
				...discovery,
			},
			{
				id: "sibling",
				reads: expect.any(Array),
			},
		],
	});

	const matches = await client.callTool(search);
	expect(graphTextFn(matches).text).toContain("[item:puppy]");
	const navigation = matches.structuredContent;
	assert(
		isMatching(
			{
				reads: P.array({
					name: "graph_connections",
					arguments: P.record(P.string, P.unknown),
				}),
			},
			navigation,
		),
	);
	const read = navigation.reads.find(({ arguments: args }) => args.from === "item:puppy");
	assert.isDefined(read);
	const relationships = graphTextFn(await client.callTool(read));
	expect(relationships.snapshotId).toBe(search.arguments.snapshotId);
	expect(relationships.text).toContain("[item:puppy]");
});
