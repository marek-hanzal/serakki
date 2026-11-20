import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { createCollectionProjectFixtureFn } from "./collectionPageToken.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	type McpHarness,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("rejects foreign collection pages and expires a pinned page after write or same-revision Refresh", async () => {
	let repository: McpHarness["repository"];
	const {
		ownership,
		port,
		repository: owned,
	} = await createMcpHarness(Effect.runPromise, undefined, undefined, undefined, (projectId) =>
		Effect.map(repository.refreshProjectFx(projectId), ({ project: fresh, token }) => ({
			status: "refreshed" as const,
			projectId: fresh.projectId,
			token,
			revision: fresh.revision,
			itemCount: fresh.config.itemById.size,
			resourceCount: fresh.resources.length,
		})),
	);
	repository = owned;
	const createProject = createCollectionProjectFixtureFn(repository);
	const firstProject = await createProject("collection-page-a");
	const secondProject = await createProject("collection-page-b");

	ownership.setProjectContextFn(firstProject);
	const client = await connectMcpClient(port);
	const filters = {
		query: "audit",
		limit: 1,
	};
	const requests = [
		{
			name: "item_collection",
			arguments: {
				...filters,
				response: "compact",
			},
		},
		{
			name: "artwork_collection",
			arguments: {
				...filters,
				filter: "unused",
			},
		},
		{
			name: "audio_collection",
			arguments: {
				...filters,
				type: "music",
			},
		},
		{
			name: "space_collection",
			arguments: filters,
		},
		{
			name: "atmosphere_collection",
			arguments: filters,
		},
		{
			name: "note_collection",
			arguments: {
				...filters,
				itemUid: U.water,
				resourceUid: U.waterArtwork,
			},
		},
	];
	const call = {
		name: P.string,
		arguments: P.record(P.string, P.unknown),
	};
	const capturePages = async (token: string, scope = requests) => {
		const pages = [];
		for (const request of scope) {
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
			const { previous } = secondNavigation;
			expect(secondNavigation.matches).toHaveLength(1);
			expect(secondNavigation.matches).not.toEqual(firstMatch);
			expect(previous).toEqual({
				name: request.name,
				arguments: {
					...request.arguments,
					token,
					page: 1,
				},
			});
			pages.push({
				request,
				next,
			});
		}
		return pages;
	};
	const assertStale = async (
		pages: Awaited<ReturnType<typeof capturePages>>,
		newToken: string,
	) => {
		for (const { request, next } of pages) {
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
		}
	};

	const firstToken = await readMcpProjectTokenFn(client);
	const firstPages = await capturePages(firstToken);
	ownership.setProjectContextFn(secondProject);
	const secondToken = await readMcpProjectTokenFn(client);
	expect(secondToken).not.toBe(firstToken);
	await assertStale(firstPages, secondToken);

	const secondPages = await capturePages(secondToken, requests.slice(0, 1));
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
	await assertStale(secondPages, writtenToken);

	const beforeRefresh = await capturePages(writtenToken, requests.slice(0, 1));
	await Effect.runPromise(repository.awaitIdleFx);
	const before = await Effect.runPromise(repository.readProjectFx(secondProject));
	expect(
		(
			await client.callTool({
				name: "refresh_project",
				arguments: {},
			})
		).isError,
	).not.toBe(true);
	const after = await Effect.runPromise(repository.readProjectFx(secondProject));
	expect(after?.revision).toBe(before?.revision);
	const refreshedToken = await readMcpProjectTokenFn(client);
	expect(refreshedToken).not.toBe(writtenToken);
	await assertStale(beforeRefresh, refreshedToken);
});
