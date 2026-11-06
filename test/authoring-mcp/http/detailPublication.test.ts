import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { createCollectionProjectFixtureFn } from "./collectionPageToken.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("keeps authored collection and section links on their original publication", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const createProject = createCollectionProjectFixtureFn(repository);
	const first = await createProject("detail-a");
	const second = await createProject("detail-b");
	ownership.setProjectContextFn(first);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const token = await readMcpProjectTokenFn(client);
	const call = {
		name: P.string,
		arguments: P.record(P.string, P.unknown),
	};
	const readFirst = async (
		name: string,
		args: Record<string, unknown>,
		expectedToken = token,
	) => {
		const response = await client.callTool({
			name,
			arguments: args,
		});
		expect(response.isError).not.toBe(true);
		const result = response.structuredContent;
		if (
			!isMatching(
				{
					reads: P.array(call),
				},
				result,
			) ||
			result.reads[0] === undefined
		)
			throw new Error(`Missing Read from ${name}.`);
		const read = result.reads[0];
		expect(read.arguments.token).toBe(expectedToken);
		return read;
	};

	const item = await readFirst("item_collection", {
		query: "forge",
	});
	const space = await readFirst("space_collection", {
		query: "initial",
	});
	const atmosphere = await readFirst("atmosphere_collection", {
		query: "atmosphere:default",
	});
	const note = await readFirst("note_collection", {
		query: "audit",
	});
	const section = await readFirst("item_read", {
		itemUid: "forge",
		format: "text",
		token,
	});
	const definition = await readFirst(section.name, section.arguments);
	expect((await client.callTool(definition)).isError).not.toBe(true);

	ownership.setProjectContextFn(second);
	const freshToken = await readMcpProjectTokenFn(client);
	expect(freshToken).not.toBe(token);
	for (const { request, restart } of [
		{
			request: item,
			restart: {
				name: "item_collection",
				arguments: {
					query: "forge",
				},
			},
		},
		{
			request: space,
			restart: {
				name: "space_collection",
				arguments: {
					query: "initial",
				},
			},
		},
		{
			request: atmosphere,
			restart: {
				name: "atmosphere_collection",
				arguments: {
					query: "atmosphere:default",
				},
			},
		},
		{
			request: note,
			restart: {
				name: "note_collection",
				arguments: {},
			},
		},
		{
			request: section,
			restart: {
				name: "item_collection",
				arguments: {
					query: "forge",
				},
			},
		},
		{
			request: definition,
			restart: {
				name: "item_collection",
				arguments: {
					query: "forge",
				},
			},
		},
	]) {
		const stale = await client.callTool(request);
		expect(stale.isError, request.name).toBe(true);
		expect(stale.structuredContent).toEqual({
			code: "STALE_PROJECT_SNAPSHOT",
			restart,
		});
		const navigation = stale.structuredContent;
		if (
			!isMatching(
				{
					restart: call,
				},
				navigation,
			)
		)
			throw new Error("Missing Restart call.");
		const rediscovered = await client.callTool(navigation.restart);
		expect(rediscovered.isError).not.toBe(true);
		expect(rediscovered.structuredContent).toMatchObject({
			reads: expect.arrayContaining([
				expect.objectContaining({
					arguments: expect.objectContaining({
						token: freshToken,
					}),
				}),
			]),
		});
	}

	const beforeRefreshRead = await readFirst(
		"item_collection",
		{
			query: "forge",
		},
		freshToken,
	);
	await Effect.runPromise(repository.awaitIdleFx);
	const beforeRefresh = await Effect.runPromise(repository.readProjectFx(second));
	const afterRefresh = await Effect.runPromise(repository.refreshProjectFx(second));
	expect(afterRefresh.revision).toBe(beforeRefresh?.revision);
	expect(await readMcpProjectTokenFn(client)).not.toBe(freshToken);
	const staleAfterRefresh = await client.callTool(beforeRefreshRead);
	expect(staleAfterRefresh).toMatchObject({
		isError: true,
		structuredContent: {
			code: "STALE_PROJECT_SNAPSHOT",
			restart: {
				name: "item_collection",
				arguments: {
					query: "forge",
				},
			},
		},
	});
});
