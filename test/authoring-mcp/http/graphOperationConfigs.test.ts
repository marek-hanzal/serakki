import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";

import { afterEach, assert, expect, it } from "vitest";
import type { GraphOperationReadResult } from "~/graph/type/GraphOperationReadResult";
import { cleanupMcpHarnesses } from "./support/createMcpHarness";
import { createGraphDiscoveryFixtureFn, graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";

afterEach(cleanupMcpHarnesses);

it("hydrates only selected canonical operations and rejects a revision changed since discovery", async () => {
	const { client, config, repository } = await createGraphDiscoveryFixtureFn();
	const owner = "item:puppy";
	const discoveryResult = await client.callTool({
		name: "graph_operations",
		arguments: {
			owner,
		},
	});
	const discovery = graphTextFn(discoveryResult);
	const encoded = /^Read: graph_operations_json\((.+)\)$/m.exec(discovery.text)?.[1];
	if (encoded === undefined) throw new Error("Missing graph operation detail call.");
	const structured = discoveryResult.structuredContent;
	const operationCall = {
		name: "graph_operations_json",
		arguments: {
			revision: discovery.revision,
			snapshotId: discovery.snapshotId,
			operationIds: P.array(P.string),
		},
	} as const;
	const listing = {
		read: operationCall,
		reads: P.array(operationCall),
		matches: P.array({
			id: P.string,
			title: P.string,
			kind: P.string,
			owner,
			lineUid: P.optional(P.string),
		}),
	};
	assert(isMatching(listing, structured));
	const { read, reads, matches } = structured;
	expect(JSON.parse(encoded)).toEqual(read.arguments);
	expect(read).toEqual(reads[0]);
	expect(matches.map(({ id }) => id)).toEqual(discovery.operationIds);
	expect(reads.map(({ arguments: args }) => args.operationIds)).toEqual(
		matches.map(({ id }) => [
			id,
		]),
	);

	const batch = await client.callTool({
		name: "graph_batch",
		arguments: {
			revision: discovery.revision,
			snapshotId: discovery.snapshotId,
			queries: [
				{
					id: "puppy-operations",
					query: {
						kind: "operations",
						owner,
					},
				},
			],
		},
	});
	const batchContent = batch.structuredContent;
	assert(
		isMatching(
			{
				queries: P.array(listing),
			},
			batchContent,
		),
	);
	const batchedListing = batchContent.queries[0];
	expect(batchedListing?.matches).toEqual(matches);
	expect(batchedListing?.reads).toEqual(reads);

	const second = matches[1];
	assert.isDefined(second);
	for (const followup of [
		reads[1],
		batchedListing?.reads[1],
	]) {
		assert.isDefined(followup);
		const response = await client.callTool(followup);
		expect(response.isError).not.toBe(true);
		const result = toolJsonFn<GraphOperationReadResult>(response);
		expect(result.operations.map(({ id }) => id)).toEqual([
			second.id,
		]);
		expect(result.snapshotId).toBe(discovery.snapshotId);
	}
	const firstResponse = await client.callTool(read);
	const first = toolJsonFn<GraphOperationReadResult>(firstResponse);
	expect(firstResponse.structuredContent).toEqual({
		projectId: first.projectId,
		revision: first.revision,
		snapshotId: first.snapshotId,
	});
	expect(first.revision).toBe(discovery.revision);
	expect(first.snapshotId).toBe(discovery.snapshotId);
	expect(first.operations.map(({ id }) => id)).toEqual(discovery.operationIds.slice(0, 1));
	expect(first.issues).toEqual([]);

	for (const args of [
		{
			owner,
			aggregate: {
				mode: "count",
			},
		},
		{
			owner,
			aggregate: {
				mode: "group",
				by: "kind",
			},
		},
		{
			owner,
			filter: {
				visibleConditionUid: "absent-condition",
			},
		},
	]) {
		const response = await client.callTool({
			name: "graph_operations",
			arguments: args,
		});
		const result = graphTextFn(response);
		expect(result.operationIds).toEqual([]);
		expect(result.text).not.toMatch(/^Read:/m);
		expect(response.structuredContent ?? {}).not.toHaveProperty("read");
		if ("aggregate" in args) {
			expect(response.structuredContent).not.toHaveProperty("reads");
			expect(response.structuredContent).not.toHaveProperty("matches");
		} else {
			expect(response.structuredContent).toMatchObject({
				matches: [],
				reads: [],
			});
		}
	}

	const interactionId = matches.find(({ kind }) => kind === "interaction")?.id;
	assert.isDefined(interactionId);
	const branchId = matches.find(({ kind }) => kind === "interaction-branch")?.id;
	assert.isDefined(branchId);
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
					branchId,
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
		branchId,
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
	const hydratedBranch = hydrated.operations[1];
	assert(hydratedBranch.kind === "interaction-branch");
	const interactionIndex = hydratedBranch.source[3];
	assert(typeof interactionIndex === "number");
	const authored = config.items.puppy!.interactions![interactionIndex];
	expect(hydratedBranch.interaction.uid).toBe(authored.uid);
	expect(hydratedBranch.data).toEqual(authored[hydratedBranch.branch]);
	expect(hydratedBranch.source).toEqual([
		"items",
		"puppy",
		"interactions",
		interactionIndex,
		hydratedBranch.branch,
	]);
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
	expect((await client.callTool(read)).isError).toBe(true);
});

it("reuses structured snapshot pins from a batch and a standalone count with no navigation", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const countArguments = {
		owner: "item:puppy",
		aggregate: {
			mode: "count",
		},
	};
	const batch = await client.callTool({
		name: "graph_batch",
		arguments: {
			queries: [
				{
					id: "count",
					query: {
						kind: "operations",
						...countArguments,
					},
				},
			],
		},
	});
	const page = graphTextFn(batch);
	const identity = {
		projectId: P.string,
		revision: P.number,
		snapshotId: P.string,
	};
	const batchContent = batch.structuredContent;
	assert(isMatching(identity, batchContent));
	const { projectId, revision, snapshotId } = batchContent;
	expect(batchContent).toEqual({
		projectId: page.projectId,
		revision: page.revision,
		snapshotId: page.snapshotId,
		queries: [
			{
				id: "count",
				status: "yes",
				truncated: false,
				reasons: [],
				count: expect.any(Number),
				complete: true,
			},
		],
	});

	const count = await client.callTool({
		name: "graph_operations",
		arguments: {
			...countArguments,
			revision,
			snapshotId,
		},
	});
	expect(graphTextFn(count).text).toMatch(/^Count: \d+$/m);
	const countContent = count.structuredContent;
	assert(isMatching(identity, countContent));
	expect(countContent).toEqual({
		projectId,
		revision,
		snapshotId,
		count: expect.any(Number),
		complete: true,
	});

	const follow = await client.callTool({
		name: "graph_search",
		arguments: {
			query: "puppy",
			revision: countContent.revision,
			snapshotId: countContent.snapshotId,
		},
	});
	expect(graphTextFn(follow).text).toContain("[item:puppy]");
	expect(follow.structuredContent).toMatchObject({
		projectId,
		revision,
		snapshotId,
	});
});

it("returns exact and interrupted counts for standalone graph queries and batch entries", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const requests = [
		{
			kind: "operations",
			arguments: {
				owner: "item:puppy",
				aggregate: {
					mode: "count",
				},
			},
			label: "Count",
		},
		{
			kind: "audit",
			arguments: {
				audit: "no-producer",
				itemUids: [
					"puppy",
					"fawn",
				],
				mode: "count",
			},
			label: "Audit matches",
		},
	];
	const queries = [];
	const expected = [];
	for (const { kind, arguments: args, label } of requests) {
		for (const complete of [
			true,
			false,
		]) {
			const input = complete
				? args
				: {
						...args,
						maxExpansions: 1,
					};
			const response = await client.callTool({
				name: `graph_${kind}`,
				arguments: input,
			});
			const { text } = graphTextFn(response);
			const textCount = new RegExp(
				`^${label}: ${complete ? "" : "≥"}(\\d+)${complete ? "" : " \\(incomplete; total unknown\\)"}$`,
				"m",
			).exec(text)?.[1];
			assert.isDefined(textCount);
			const id = `${kind}-${complete ? "exact" : "lower-bound"}`;
			const count = Number(textCount);
			expect(response.structuredContent).toMatchObject({
				count,
				complete,
			});
			queries.push({
				id,
				query: {
					kind,
					...input,
				},
			});
			expected.push({
				id,
				count,
				complete,
			});
		}
	}

	const batch = await client.callTool({
		name: "graph_batch",
		arguments: {
			queries,
		},
	});
	expect(batch.isError).not.toBe(true);
	expect(batch.structuredContent).toMatchObject({
		queries: expected,
	});
});

it("returns grouped rows in display order and replays their focused and batch continuations", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const args = {
		owner: "item:puppy",
		aggregate: {
			mode: "group",
			by: "kind",
		},
		limit: 1,
	};
	const group = {
		key: P.union(P.string, null),
		label: P.string,
		count: P.number,
	};
	const grouped = {
		by: "kind",
		groups: P.array(group),
	} as const;
	const continuation = {
		name: "graph_operations",
		arguments: P.record(P.string, P.unknown),
	} as const;
	const run = (arguments_: Record<string, unknown>) =>
		client.callTool({
			name: "graph_operations",
			arguments: arguments_,
		});
	const full = await run({
		...args,
		limit: 200,
	});
	const fullContent = full.structuredContent;
	assert(isMatching(grouped, fullContent));
	expect(fullContent.groups).toHaveLength(3);
	expect(
		graphTextFn(full)
			.text.split("\n")
			.filter((line) => line.startsWith("- ")),
	).toEqual(fullContent.groups.map(({ label, count }) => `- ${label}: ${count}`));

	const focused = await run(args);
	const first = focused.structuredContent;
	assert(
		isMatching(
			{
				...grouped,
				continue: continuation,
			},
			first,
		),
	);
	const batch = await client.callTool({
		name: "graph_batch",
		arguments: {
			queries: [
				{
					id: "groups",
					query: {
						kind: "operations",
						...args,
					},
				},
			],
		},
	});
	const batchContent = batch.structuredContent;
	assert(
		isMatching(
			{
				queries: [
					{
						id: "groups",
						...grouped,
						continue: continuation,
					},
				],
			},
			batchContent,
		),
	);

	for (const entry of [
		first,
		batchContent.queries[0],
	]) {
		expect(entry.groups).toEqual(fullContent.groups.slice(0, 1));
		let nextCall: typeof entry.continue | undefined = entry.continue;
		for (const expected of fullContent.groups.slice(1)) {
			assert.isDefined(nextCall);
			const next = await client.callTool(nextCall);
			expect(graphTextFn(next).snapshotId).toBe(graphTextFn(full).snapshotId);
			const nextContent = next.structuredContent;
			assert(
				isMatching(
					{
						...grouped,
						continue: P.optional(continuation),
					},
					nextContent,
				),
			);
			expect(nextContent.groups).toEqual([
				expected,
			]);
			nextCall = nextContent.continue;
		}
		expect(nextCall).toBeUndefined();
	}
});

it("hydrates sampled evidence from structured audit lists and preserves batch pagination", async () => {
	const { client } = await createGraphDiscoveryFixtureFn();
	const args = {
		audit: "no-producer",
		itemUids: [
			"puppy",
			"fawn",
		],
		mode: "list",
		limit: 1,
	};
	const focused = await client.callTool({
		name: "graph_audit",
		arguments: args,
	});
	const call = {
		name: "graph_audit",
		arguments: P.record(P.string, P.unknown),
	};
	const matchRow = {
		nodeId: P.string,
		reason: P.string,
		facts: P.array({
			kind: P.string,
			count: P.number,
		}),
	};
	const page = focused.structuredContent;
	assert(
		isMatching(
			{
				revision: P.number,
				snapshotId: P.string,
				matches: [
					matchRow,
				],
				continue: call,
			},
			page,
		),
	);
	expect(graphTextFn(focused).text).toContain(`[${page.matches[0].nodeId}]`);

	const batch = await client.callTool({
		name: "graph_batch",
		arguments: {
			queries: [
				{
					id: "audit",
					query: {
						kind: "audit",
						...args,
					},
				},
			],
		},
	});
	const batched = batch.structuredContent;
	assert(
		isMatching(
			{
				queries: [
					{
						id: "audit",
						matches: [
							matchRow,
						],
						continue: call,
					},
				],
			},
			batched,
		),
	);
	expect(batched.queries[0].matches).toEqual(page.matches);
	const next = await client.callTool(batched.queries[0].continue);
	const nextPage = next.structuredContent;
	assert(
		isMatching(
			{
				matches: [
					matchRow,
				],
			},
			nextPage,
		),
	);
	expect(nextPage.matches[0].nodeId).not.toBe(page.matches[0].nodeId);
	const puppy = [
		...page.matches,
		...nextPage.matches,
	].find(({ nodeId }) => nodeId === "item:puppy");
	const behavior = puppy?.facts.find(({ kind }) => kind === "behavior");
	assert(
		isMatching(
			{
				operationIds: [
					P.string,
					...P.array(P.string),
				],
			},
			behavior,
		),
	);
	const [operationId] = behavior.operationIds;
	const hydrated = toolJsonFn<GraphOperationReadResult>(
		await client.callTool({
			name: "graph_operations_json",
			arguments: {
				revision: page.revision,
				snapshotId: page.snapshotId,
				operationIds: [
					operationId,
				],
			},
		}),
	);
	expect(hydrated.operations).toMatchObject([
		{
			id: operationId,
		},
	]);

	const count = await client.callTool({
		name: "graph_audit",
		arguments: {
			...args,
			mode: "count",
		},
	});
	expect(count.structuredContent).toMatchObject({
		count: 2,
		complete: true,
	});
	expect(count.structuredContent).not.toHaveProperty("matches");
});
