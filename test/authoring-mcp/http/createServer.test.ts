import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { toolJsonFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpReceiptTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("opens an exact handbook excerpt from the selected structured search result", async () => {
	const { ownership, port } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const overview = await client.callTool({
		name: "knowledge",
		arguments: {},
	});
	const index = overview.structuredContent;
	if (
		!isMatching(
			{
				matches: P.array({
					topic: P.string,
					description: P.string,
				}),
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
	expect(index.matches.map(({ topic }) => topic)).toEqual(
		index.reads.map(({ arguments: args }) => args.topic),
	);
	const authoring = index.reads[index.matches.findIndex(({ topic }) => topic === "authoring")];
	if (authoring === undefined) throw new Error("Missing authoring topic link.");
	const opened = await client.callTool(authoring);
	expect(opened.isError).not.toBe(true);
	expect(opened.structuredContent).toMatchObject({
		reads: expect.arrayContaining([
			{
				name: "knowledge",
				arguments: {
					topic: "authoring-items",
				},
			},
		]),
	});

	const search = await client.callTool({
		name: "knowledge_search",
		arguments: {
			queries: [
				"graph_connections cursor",
				"note_collection",
			],
			limit: 2,
		},
	});
	expect(search.isError).not.toBe(true);
	const text = search.content[0];
	const structured = search.structuredContent;
	if (
		text?.type !== "text" ||
		!isMatching(
			{
				matches: P.array({
					topic: P.string,
					headingPath: P.array(P.string),
					startLine: P.number,
					endLine: P.number,
					matchedQueries: P.array(P.number),
					preview: P.string,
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
	expect(structured.reads).toHaveLength(2);
	expect(
		structured.matches.map(({ topic, startLine, endLine }) => [
			{
				topic,
				startLine,
				endLine,
			},
		]),
	).toEqual(structured.reads.map(({ arguments: args }) => args.excerpts));
	expect(structured.reads.map(({ arguments: args }) => args)).toEqual(
		[
			...text.text.matchAll(/^Read: knowledge\((.+)\)$/gm),
		].map(([, args]) => JSON.parse(args)),
	);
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
	await Effect.runPromise(ownership.startLocalFx);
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
		name: "rename_item",
		arguments: {
			itemUid: "water",
			title: "Still water",
			token: project.token,
		},
	});
	const nextToken = readMcpReceiptTokenFn(renamed);
	expect(nextToken).not.toBe(project.token);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.config.itemById.get("water")?.title).toBe("Still water");

	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	const summaryText = summary.content
		.filter((entry) => entry.type === "text")
		.map((entry) => entry.text)
		.join("\n");
	expect(root).not.toBeNull();
	expect(summaryText).toContain(`Project ID: ${project.projectId}\nSource root: ${root}\n`);
	expect(summaryText).toContain(`Token: ${project.token}\n`);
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
