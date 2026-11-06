import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { createCollectionProjectFixtureFn } from "./collectionPageToken.test/fixture";
import { toolTextFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	type McpHarness,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("rejects both page directions for every collection after switching, writing or refreshing at the same revision", async () => {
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
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const filters = {
		query: "audit",
		limit: 1,
	};
	const requests = [
		{
			name: "item_collection",
			arguments: filters,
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
				itemUid: "water",
				resourceUid: "artwork:water",
			},
		},
	];
	const call = {
		name: P.string,
		arguments: P.record(P.string, P.unknown),
	};
	const capturePages = async (token: string) => {
		const pages = [];
		for (const request of requests) {
			const first = await client.callTool(request);
			const firstText = toolTextFn(first);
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
			expect(firstMatch).toEqual([
				expect.objectContaining(
					request.name === "note_collection"
						? {
								noteId: expect.any(String),
								excerpt: expect.stringContaining("Audit"),
							}
						: {
								uid: expect.any(String),
								title: expect.any(String),
							},
				),
			]);
			expect(next).toEqual({
				name: request.name,
				arguments: {
					...request.arguments,
					token,
					page: 2,
				},
			});
			expect(firstText).toContain(
				`Continue: ${next.name}(${JSON.stringify(next.arguments)})`,
			);
			const second = await client.callTool(next);
			const secondText = toolTextFn(second);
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
			expect(secondText).toContain(
				`Previous: ${previous.name}(${JSON.stringify(previous.arguments)})`,
			);
			pages.push({
				request,
				previous,
				next,
			});
		}
		return pages;
	};
	const assertStale = async (
		pages: Awaited<ReturnType<typeof capturePages>>,
		newToken: string,
	) => {
		for (const { request, previous, next } of pages) {
			for (const stale of [
				previous,
				next,
			]) {
				const result = await client.callTool(stale);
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
				const { restart } = navigation;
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
				expect(result.content).toEqual([
					{
						type: "text",
						text: expect.stringContaining(
							`Restart: ${restart.name}(${JSON.stringify(restart.arguments)})`,
						),
					},
				]);
				const fresh = await client.callTool(restart);
				expect(toolTextFn(fresh)).toContain(`Token: ${newToken}`);
				expect(fresh.structuredContent).toMatchObject({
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
		}
	};

	const firstToken = await readMcpProjectTokenFn(client);
	const firstPages = await capturePages(firstToken);
	ownership.setProjectContextFn(secondProject);
	const secondToken = await readMcpProjectTokenFn(client);
	expect(secondToken).not.toBe(firstToken);
	await assertStale(firstPages, secondToken);

	const secondPages = await capturePages(secondToken);
	const writtenToken = readMcpReceiptTokenFn(
		await client.callTool({
			name: "rename_item",
			arguments: {
				itemUid: "water",
				title: "Audit renamed water",
				token: secondToken,
			},
		}),
	);
	expect(writtenToken).not.toBe(secondToken);
	await assertStale(secondPages, writtenToken);

	const beforeRefresh = await capturePages(writtenToken);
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
