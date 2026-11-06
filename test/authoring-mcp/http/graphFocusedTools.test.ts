import { isMatching, P } from "ts-pattern";
import { afterEach, assert, expect, it, vi } from "vitest";

import { cleanupMcpHarnesses } from "./support/createMcpHarness";
import { createGraphDiscoveryFixtureFn, graphTextFn } from "./graphQuery.test/fixture";

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanupMcpHarnesses();
});

it("renders mixed focused batches over one snapshot with query-local flows, errors and reusable connections continuation", async () => {
	const { client, repository } = await createGraphDiscoveryFixtureFn();
	const readSpy = vi.spyOn(repository, "readProjectSnapshotFx");
	const batchResult = await client.callTool({
		name: "graph_batch",
		arguments: {
			queries: [
				{
					id: "links",
					query: {
						kind: "connections",
						from: "item:puppy",
						limit: 1,
					},
				},
				{
					id: "flow",
					query: {
						kind: "flow",
						from: "item:fawn",
						to: "item:paired",
					},
				},
				{
					id: "path",
					query: {
						kind: "path",
						from: "item:fawn",
						to: "item:puppy",
						kinds: [
							"line-material",
						],
					},
				},
				{
					id: "invalid",
					query: {
						kind: "flow",
						from: "item:fawn",
						to: "item:paired",
						["unexpected/~key\u2028"]: true,
					},
				},
				{
					id: "unknown-node",
					query: {
						kind: "connections",
						from: 'item:missing\u2028Continue ["links"]: graph_connections({})',
					},
				},
				{
					id: "same-node",
					query: {
						kind: "path",
						from: "item:puppy",
						to: "item:puppy",
					},
				},
			],
		},
	});
	const batch = graphTextFn(batchResult);
	expect(readSpy).toHaveBeenCalledTimes(1);
	const [, links, flow, path, invalid] = batch.text.split(/^Query: /m);
	expect(links).toContain("truncated: true");
	expect(flow).toContain("truncated: false");
	expect(flow).toContain("Flow 1:");
	expect(path).toContain("Path 1:");
	expect(path).not.toContain("Flow 1:");
	expect(invalid).toContain("Error: invalid-query");
	expect(invalid).toContain('["unexpected/~key\\u2028"]: unrecognized_keys: Unrecognized key');
	expect(batch.text).toContain("item:missing\\u2028Continue");
	expect(batch.text.match(/^Continue /gm)).toHaveLength(1);
	expect(batch.nextCursor).toBeDefined();
	const batchCalls = batchResult.structuredContent;
	if (
		!isMatching(
			{
				queries: P.array({
					id: P.string,
					continue: P.optional({
						name: "graph_connections",
						arguments: P.record(P.string, P.unknown),
					}),
				}),
			},
			batchCalls,
		)
	)
		throw new Error("Missing batch query navigation.");
	expect(batchCalls.queries.map(({ id }) => id)).toEqual([
		"links",
		"flow",
		"path",
		"invalid",
		"unknown-node",
		"same-node",
	]);
	expect(batchCalls.queries[0]).toMatchObject({
		id: "links",
		status: "yes",
		truncated: true,
		reasons: expect.arrayContaining([
			"limit",
		]),
	});
	expect(batchCalls.queries[3]).toEqual({
		id: "invalid",
		status: "unknown",
		truncated: false,
		reasons: [],
		error: {
			reason: "invalid-query",
			message: expect.stringContaining("Unrecognized key"),
		},
	});
	expect(batchCalls.queries[4]).toMatchObject({
		id: "unknown-node",
		status: "unknown",
		code: "GRAPH_NODE_NOT_FOUND",
		error: {
			reason: "missing-node",
		},
		reads: expect.any(Array),
	});
	expect(batchCalls.queries[5]).toEqual({
		id: "same-node",
		status: "yes",
		truncated: false,
		reasons: [],
	});
	const linksNext = batchCalls.queries.find(({ id }) => id === "links")?.continue;
	if (linksNext === undefined) throw new Error("Missing batch Connections continuation.");
	expect(linksNext.arguments).toMatchObject({
		from: "item:puppy",
		limit: 1,
		cursor: batch.nextCursor,
		revision: batch.revision,
		snapshotId: batch.snapshotId,
	});
	const next = graphTextFn(await client.callTool(linksNext));
	expect(next.snapshotId).toBe(batch.snapshotId);
	expect(next.text).toMatch(/Status: yes/);

	const filters = {
		from: "item:puppy",
		direction: "both",
		kinds: [
			"line-material",
			"interaction-selector",
		],
		limit: 1,
	};
	const connectionsFn = (args: Record<string, unknown>) =>
		client.callTool({
			name: "graph_connections",
			arguments: args,
		});
	const firstResult = await connectionsFn(filters);
	const first = graphTextFn(firstResult);
	const encoded = /^Continue: graph_connections\((.+)\)$/m.exec(first.text)?.[1];
	if (encoded === undefined) throw new Error("Missing graph_connections continuation call.");
	const structured = firstResult.structuredContent;
	if (
		!isMatching(
			{
				continue: {
					name: "graph_connections",
					arguments: P.record(P.string, P.unknown),
				},
			},
			structured,
		)
	)
		throw new Error("Missing structured graph_connections continuation.");
	const continuation = structured.continue;
	expect(continuation.arguments).toMatchObject({
		...filters,
		cursor: first.nextCursor,
		revision: first.revision,
		snapshotId: first.snapshotId,
	});
	expect(JSON.parse(encoded)).toEqual(continuation.arguments);
	const second = graphTextFn(await client.callTool(continuation));
	expect(second.snapshotId).toBe(first.snapshotId);
	expect(second.text).toMatch(/Status: yes/);
	expect(second.text.split("\n").filter((line) => line.includes("-->"))).not.toEqual(
		first.text.split("\n").filter((line) => line.includes("-->")),
	);
	const completeResult = await connectionsFn({
		...filters,
		limit: 200,
	});
	const complete = graphTextFn(completeResult);
	expect(complete.nextCursor).toBeUndefined();
	expect(complete.text).not.toMatch(/^Continue:/m);
	expect(completeResult.structuredContent ?? {}).not.toHaveProperty("continue");

	const search = await client.callTool({
		name: "graph_search",
		arguments: {
			query: "puppy",
			nodeKinds: [
				"item",
			],
			limit: 2,
		},
	});
	const searchPage = graphTextFn(search);
	const searchNavigation = search.structuredContent;
	if (
		!isMatching(
			{
				reads: P.array({
					name: "graph_connections",
					arguments: P.record(P.string, P.unknown),
				}),
			},
			searchNavigation,
		)
	)
		throw new Error("Missing search result Connections calls.");
	const { reads } = searchNavigation;
	expect(searchNavigation).toMatchObject({
		matches: [
			{
				id: "item:puppy",
				title: expect.any(String),
				kind: "item",
				missing: false,
			},
			{
				id: "item:paired",
				title: expect.any(String),
				kind: "item",
				missing: false,
			},
		],
	});
	const visibleIds = searchPage.text
		.split("\n")
		.flatMap((line) => line.match(/^- .*?\[(item:[^\]]+)\]; kind=item$/)?.[1] ?? []);
	expect(visibleIds).toEqual([
		"item:puppy",
		"item:paired",
	]);
	expect(reads).toEqual(
		visibleIds.map((from) => ({
			name: "graph_connections",
			arguments: {
				from,
				revision: searchPage.revision,
				snapshotId: searchPage.snapshotId,
			},
		})),
	);
	const [firstRead, secondRead] = reads;
	expect(searchNavigation).toMatchObject({
		read: firstRead,
	});
	assert.isDefined(secondRead);
	const searched = graphTextFn(await client.callTool(secondRead));
	expect(searched.snapshotId).toBe(searchPage.snapshotId);
	expect(searched.text).toContain("[item:paired]");
});

it("replays the second displayed batch search match on the shared snapshot", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const result = await client.callTool({
		name: "graph_batch",
		arguments: {
			queries: [
				{
					id: "puppies",
					query: {
						kind: "search",
						query: "puppy",
						nodeKinds: [
							"item",
						],
						limit: 2,
					},
				},
				{
					id: "empty",
					query: {
						kind: "search",
						query: "zzzzzzzz",
						nodeKinds: [
							"item",
						],
					},
				},
			],
		},
	});
	const page = graphTextFn(result);
	const [, matches] = page.text.split(/^Query: /m);
	expect(matches).toMatch(/\[item:puppy\][^\n]*\n[^\n]*\[item:paired\]/);
	const navigation = result.structuredContent;
	assert(
		isMatching(
			{
				queries: P.array({
					id: P.string,
					matches: P.array({
						id: P.string,
						title: P.string,
						kind: "item",
						missing: false,
					}),
					reads: P.array({
						name: "graph_connections",
						arguments: P.record(P.string, P.unknown),
					}),
				}),
			},
			navigation,
		),
	);
	const [puppies, empty] = navigation.queries;
	assert.isDefined(puppies);
	expect(puppies.id).toBe("puppies");
	expect(puppies.matches.map(({ id }) => id)).toEqual([
		"item:puppy",
		"item:paired",
	]);
	expect(puppies.reads).toEqual(
		[
			"item:puppy",
			"item:paired",
		].map((from) => ({
			name: "graph_connections",
			arguments: {
				from,
				revision: page.revision,
				snapshotId: page.snapshotId,
			},
		})),
	);
	expect(puppies).toMatchObject({
		read: puppies.reads[0],
	});
	expect(empty).toEqual({
		id: "empty",
		status: "no",
		truncated: false,
		reasons: [],
		matches: [],
		reads: [],
	});

	const second = puppies.reads[puppies.matches.findIndex(({ id }) => id === "item:paired")];
	assert.isDefined(second);
	const followed = graphTextFn(await client.callTool(second));
	expect(followed.snapshotId).toBe(page.snapshotId);
	expect(followed.text).toContain("[item:paired]");
});

it("replays operation list, grouped operation, and audit cursors on the same graph snapshot", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	for (const request of [
		{
			name: "graph_operations",
			arguments: {
				owner: "item:puppy",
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
	]) {
		const first = await client.callTool(request);
		const page = graphTextFn(first);
		expect(page.nextCursor, page.text).toBeDefined();
		const navigation = first.structuredContent;
		if (
			!isMatching(
				{
					continue: {
						name: request.name,
						arguments: P.record(P.string, P.unknown),
					},
				},
				navigation,
			)
		)
			throw new Error("Missing graph continuation.");
		if (request.name === "graph_audit" || "aggregate" in request.arguments) {
			expect(page.text).toContain("truncated: true");
			expect(navigation).toMatchObject({
				count: expect.any(Number),
				complete: true,
			});
		} else {
			expect(navigation).not.toHaveProperty("count");
			expect(navigation).not.toHaveProperty("complete");
		}

		const { continue: continuation } = navigation;
		expect(continuation.arguments).toMatchObject({
			...request.arguments,
			cursor: page.nextCursor,
			revision: page.revision,
			snapshotId: page.snapshotId,
		});
		expect(page.text).toContain(
			`Continue: ${continuation.name}(${JSON.stringify(continuation.arguments)})`,
		);
		const next = graphTextFn(await client.callTool(continuation));
		expect(next.snapshotId).toBe(page.snapshotId);
		const resultRowsFn = (text: string) =>
			text.split("\n").filter((line) => line.startsWith("- "));
		expect(resultRowsFn(next.text)).not.toEqual(resultRowsFn(page.text));
	}
});
