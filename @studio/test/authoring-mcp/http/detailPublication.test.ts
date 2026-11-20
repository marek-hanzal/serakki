import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { createCollectionProjectFn } from "./collectionPageToken.test/fixture";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	createMcpProjectFn,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("keeps authored collection and section links on their original publication", async () => {
	const { client, ownership, repository, token } = await createMcpHarness({
		project: createCollectionProjectFn("detail-a"),
	});
	const second = await createMcpProjectFn(repository, createCollectionProjectFn("detail-b"));
	const call = {
		name: P.string,
		arguments: P.record(P.string, P.unknown),
	};
	const readFirst = async (name: string, args: Record<string, unknown>) => {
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
		expect(read.arguments.token).toBe(token);
		return read;
	};

	const collection = {
		query: "Audit",
		limit: 1,
	};
	const collectionRead = await readFirst("item_collection", {
		...collection,
		query: "  Audit  ",
	});
	expect(collectionRead.arguments.collection).toEqual(collection);
	const section = await readFirst("item_read", {
		itemUid: U.forge,
		format: "text",
		token,
	});
	const definition = await readFirst(section.name, section.arguments);
	expect((await client.callTool(definition)).isError).not.toBe(true);

	ownership.setProjectContextFn(second.projectId);
	const freshToken = await readMcpProjectTokenFn(client);
	expect(freshToken).not.toBe(token);
	for (const { request, restart } of [
		{
			request: collectionRead,
			restart: {
				name: "item_collection",
				arguments: {
					...collection,
					page: 1,
				},
			},
		},
		{
			request: section,
			restart: {
				name: "item_collection",
				arguments: {
					query: String(U.forge),
				},
			},
		},
		{
			request: definition,
			restart: {
				name: "item_collection",
				arguments: {
					query: String(U.forge),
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
		if (request.arguments.collection !== undefined) {
			expect(rediscovered.structuredContent).toMatchObject({
				reads: [
					expect.objectContaining({
						arguments: expect.objectContaining({
							token: freshToken,
							collection: request.arguments.collection,
						}),
					}),
				],
			});
		}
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
});
