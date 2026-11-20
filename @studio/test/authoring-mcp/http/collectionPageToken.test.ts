import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { createCollectionProjectFn } from "./collectionPageToken.test/fixture";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	createMcpProjectFn,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("rejects foreign collection pages and expires a pinned page after a write", async () => {
	const {
		client,
		ownership,
		repository,
		token: firstToken,
	} = await createMcpHarness({
		project: createCollectionProjectFn("collection-page-a"),
	});
	const secondProject = await createMcpProjectFn(
		repository,
		createCollectionProjectFn("collection-page-b"),
	);
	const filters = {
		query: "audit",
		limit: 1,
	};
	const itemRequest = {
		name: "item_collection",
		arguments: {
			...filters,
			response: "compact",
		},
	};
	const requests = [
		itemRequest,
		{
			name: "space_collection",
			arguments: filters,
		},
		{
			name: "atmosphere_collection",
			arguments: filters,
		},
		{
			name: "audio_collection",
			arguments: {
				type: "music",
				limit: 1,
			},
		},
	];
	type Request = (typeof requests)[number];
	const call = {
		name: P.string,
		arguments: P.record(P.string, P.unknown),
	};
	const capturePageFn = async (request: Request, token: string) => {
		const first = await client.callTool(request);
		const navigation = first.structuredContent;
		if (
			!isMatching(
				{
					continue: call,
					matches: P.array(P.unknown),
				},
				navigation,
			)
		)
			throw new Error(`Missing continuation for ${request.name}.`);
		const { continue: next } = navigation;
		const firstMatch = navigation.matches;
		expect(firstMatch).toHaveLength(1);
		expect(next).toEqual({
			name: request.name,
			arguments: {
				...request.arguments,
				token,
				page: 2,
			},
		});
		const second = await client.callTool(next);
		const secondNavigation = second.structuredContent;
		if (
			!isMatching(
				{
					previous: call,
					matches: P.array(P.unknown),
				},
				secondNavigation,
			)
		)
			throw new Error(`Missing previous page for ${request.name}.`);
		expect(secondNavigation.matches).toHaveLength(1);
		expect(secondNavigation.matches).not.toEqual(firstMatch);
		expect(secondNavigation.previous).toEqual({
			name: request.name,
			arguments: {
				...request.arguments,
				token,
				page: 1,
			},
		});
		return next;
	};
	const assertStaleFn = async (
		request: Request,
		next: Parameters<typeof client.callTool>[0],
		newToken: string,
	) => {
		const result = await client.callTool(next);
		expect(result.isError).toBe(true);
		const navigation = result.structuredContent;
		if (
			!isMatching(
				{
					restart: call,
				},
				navigation,
			)
		)
			throw new Error(`Missing restart for ${request.name}.`);
		expect(navigation).toEqual({
			code: "STALE_PROJECT_SNAPSHOT",
			restart: {
				name: request.name,
				arguments: {
					...request.arguments,
					page: 1,
				},
			},
		});
		const fresh = await client.callTool(navigation.restart);
		expect(fresh.structuredContent).toMatchObject({
			token: newToken,
			continue: {
				name: request.name,
				arguments: {
					...request.arguments,
					page: 2,
					token: newToken,
				},
			},
		});
	};

	const firstPages = [];
	for (const request of requests)
		firstPages.push({
			request,
			next: await capturePageFn(request, firstToken),
		});
	ownership.setProjectContextFn(secondProject.projectId);
	const secondToken = await readMcpProjectTokenFn(client);
	expect(secondToken).not.toBe(firstToken);
	for (const { request, next } of firstPages) await assertStaleFn(request, next, secondToken);

	const itemPage = await capturePageFn(itemRequest, secondToken);
	const writtenToken = readMcpReceiptTokenFn(
		await client.callTool({
			name: "edit_items",
			arguments: jsonToolInputFn({
				token: secondToken,
				items: [
					{
						itemUid: U.water,
						patch: {
							title: "Audit renamed water",
						},
					},
				],
			}),
		}),
	);
	expect(writtenToken).not.toBe(secondToken);
	await assertStaleFn(itemRequest, itemPage, writtenToken);
});
