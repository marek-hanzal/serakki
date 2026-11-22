import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("opens the selected handbook excerpt and its complete topic resource without an open project", async () => {
	const { port } = await createMcpHarness();
	const client = await connectMcpClient(port);
	const search = await client.callTool({
		name: "knowledge_search",
		arguments: {
			queries: [
				"board_command admission",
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

it("serves registered schema documents by exact ID without an open project", async () => {
	const { port } = await createMcpHarness();
	const client = await connectMcpClient(port);
	const readSchemaTextFn = async (id: string) => {
		const result = await client.callTool({
			name: "schema",
			arguments: {
				id,
			},
		});
		expect(result.isError).not.toBe(true);
		const content = result.content[0];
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
		return content.text;
	};
	// A registry-name $ref inside a URN-identified tool input resolves through the same tool.
	expect(
		JSON.parse(await readSchemaTextFn("urn:serakki:schema:mcp:edit-items-input")),
	).toMatchObject({
		$id: "urn:serakki:schema:mcp:edit-items-input",
		properties: {
			items: {
				items: {
					properties: {
						patch: {
							$ref: "ItemPatchSchema",
						},
					},
				},
			},
		},
	});
	expect(JSON.parse(await readSchemaTextFn("ItemPatchSchema"))).toMatchObject({
		type: "object",
	});
});

it("serves the active project and clears only the matching context", async () => {
	const { client, ownership, project } = await createMcpHarness({
		project: studioTestPayload,
	});
	ownership.clearProjectContextFn("another-project");
	const summary = await client.callTool({
		name: "project",
		arguments: {},
	});
	expect(summary.isError).not.toBe(true);
	expect(summary.structuredContent).toMatchObject({
		projectId: project.projectId,
	});
	ownership.clearProjectContextFn(project.projectId);
	for (const name of [
		"project",
		"project_json",
	])
		expect(
			(
				await client.callTool({
					name,
					arguments: {},
				})
			).isError,
		).toBe(true);
});
