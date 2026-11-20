// long-file: 280 lines; per-request server bootstrap: handbook, schema resources and project-context targeting.
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import { toolJsonFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpReceiptTokenFn,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("opens the selected handbook excerpt and its complete topic resource without an open project", async () => {
	const { port } = await createMcpHarness();
	const client = await connectMcpClient(port);
	const overview = await client.callTool({
		name: "knowledge",
		arguments: {},
	});
	const index = overview.structuredContent;
	if (
		!isMatching(
			{
				reads: P.array({
					name: "knowledge",
					arguments: {
						topic: P.string,
					},
				}),
			},
			index,
		)
	)
		throw new Error("Missing structured handbook index.");
	const gameplay = index.reads.find(({ arguments: args }) => args.topic === "gameplay");
	if (gameplay === undefined) throw new Error("Missing gameplay topic link.");
	const opened = await client.callTool(gameplay);
	expect(opened.isError).not.toBe(true);
	expect(opened.structuredContent).toMatchObject({
		reads: expect.arrayContaining([
			{
				name: "knowledge",
				arguments: {
					topic: "gameplay-lines",
				},
			},
		]),
	});

	const search = await client.callTool({
		name: "knowledge_search",
		arguments: {
			queries: [
				"graph_connections cursor",
				"delete_resources",
			],
			limit: 2,
		},
	});
	expect(search.isError).not.toBe(true);
	const structured = search.structuredContent;
	if (
		!isMatching(
			{
				matches: P.array({
					topic: P.string,
					topicUri: P.string,
				}),
				reads: P.array({
					name: "knowledge",
					arguments: {
						excerpts: P.array({
							topic: P.string,
							startLine: P.number,
							endLine: P.number,
						}),
					},
				}),
			},
			structured,
		)
	)
		throw new Error("Missing structured handbook search results.");
	const read = structured.reads[1];
	const [range] = read.arguments.excerpts;
	const result = await client.callTool(read);
	expect(result.isError).not.toBe(true);
	expect(result.content[0]).toMatchObject({
		type: "text",
		text: expect.stringContaining(
			`## ${range.topic} — lines ${range.startLine}–${range.endLine} of `,
		),
	});
	const match = structured.matches[1];
	expect(match.topic).toBe(range.topic);
	const { resources } = await client.listResources();
	expect(resources).toContainEqual(
		expect.objectContaining({
			name: match.topic,
			uri: match.topicUri,
		}),
	);
	const resource = await client.readResource({
		uri: match.topicUri,
	});
	const complete = await client.callTool({
		name: "knowledge",
		arguments: {
			topic: match.topic,
		},
	});
	expect(complete.isError).not.toBe(true);
	const content = complete.content[0];
	if (
		!isMatching(
			{
				type: "text",
				text: P.string,
			},
			content,
		)
	)
		throw new Error("Missing complete handbook topic.");
	expect(resource.contents).toEqual([
		{
			uri: match.topicUri,
			mimeType: "text/markdown",
			text: content.text,
		},
	]);
});

it("publishes exact registered schema documents as resources without an open project", async () => {
	const { port } = await createMcpHarness();
	const client = await connectMcpClient(port);
	const { resources } = await client.listResources();
	for (const [id, uri] of [
		[
			"urn:serakki:schema:mcp:edit-items-input",
			"urn:serakki:schema:mcp:edit-items-input",
		],
		[
			"ItemPatchSchema",
			"serakki://schema/ItemPatchSchema",
		],
	]) {
		const mimeType = "application/schema+json";
		expect(resources).toContainEqual(
			expect.objectContaining({
				name: id,
				uri,
				mimeType,
			}),
		);
		const tool = await client.callTool({
			name: "schema",
			arguments: {
				id,
				format: "json",
			},
		});
		expect(tool.isError).not.toBe(true);
		const content = tool.content[0];
		if (
			!isMatching(
				{
					type: "text",
					text: P.string,
				},
				content,
			)
		)
			throw new Error(`Missing registered schema ${id}.`);
		const resource = await client.readResource({
			uri,
		});
		expect(resource.contents).toEqual([
			{
				uri,
				mimeType,
				text: content.text,
			},
		]);
	}
});

it("serves the active project for writes and clears only the matching context", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const { config, resources } = studioTestPayload;
	await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...config,
				meta: {
					...config.meta,
					id: "project-context",
				},
			},
			resources,
		}),
	);
	ownership.setProjectContextFn("project-context");
	ownership.clearProjectContextFn("another-project");
	const client = await connectMcpClient(port);
	const summary = await client.callTool({
		name: "project",
		arguments: {},
	});
	expect(summary.isError).not.toBe(true);
	const project = summary.structuredContent;
	if (
		!isMatching(
			{
				projectId: P.string,
				token: P.string,
			},
			project,
		)
	)
		throw new Error("Missing structured project identity and token.");
	expect(project.projectId).toBe("project-context");
	const renamed = await client.callTool({
		name: "edit_items",
		arguments: jsonToolInputFn({
			token: project.token,
			items: [
				{
					itemUid: U.water,
					patch: {
						title: "Still water",
					},
				},
			],
		}),
	});
	const nextToken = readMcpReceiptTokenFn(renamed);
	expect(nextToken).not.toBe(project.token);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.config.itemById.get(U.water)?.title).toBe("Still water");

	expect(
		toolJsonFn(
			await client.callTool({
				name: "project_json",
				arguments: {},
			}),
		),
	).toMatchObject({
		projectId: project.projectId,
		token: nextToken,
	});
	ownership.clearProjectContextFn("project-context");
	expect(
		(
			await client.callTool({
				name: "project",
				arguments: {},
			})
		).isError,
	).toBe(true);
	expect(
		(
			await client.callTool({
				name: "project_json",
				arguments: {},
			})
		).isError,
	).toBe(true);
});
