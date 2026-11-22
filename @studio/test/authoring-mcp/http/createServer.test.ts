import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";
import { toolJsonFn, toolTextFn } from "./support/toolText";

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
	const hit = [
		...toolTextFn(search).matchAll(/^Read: knowledge\((.+)\)\nFull topic: (.+)$/gmu),
	].map(([, args, topicUri]) => ({
		args: JSON.parse(args ?? "null"),
		topicUri,
	}))[1];
	if (
		!isMatching(
			{
				args: {
					excerpts: [
						{
							topic: P.string,
							startLine: P.number,
							endLine: P.number,
						},
					],
				},
				topicUri: P.string,
			},
			hit,
		)
	)
		throw new Error("Missing handbook search Read and Full topic lines.");
	const [range] = hit.args.excerpts;
	const result = await client.callTool({
		name: "knowledge",
		arguments: hit.args,
	});
	expect(toolTextFn(result)).toContain(
		`## ${range.topic} — lines ${range.startLine}–${range.endLine} of `,
	);
	const { resources } = await client.listResources();
	expect(resources).toContainEqual(
		expect.objectContaining({
			name: range.topic,
			uri: hit.topicUri,
		}),
	);
	const resource = await client.readResource({
		uri: hit.topicUri,
	});
	const complete = await client.callTool({
		name: "knowledge",
		arguments: {
			topic: range.topic,
		},
	});
	expect(resource.contents).toEqual([
		{
			uri: hit.topicUri,
			mimeType: "text/markdown",
			text: toolTextFn(complete),
		},
	]);
});

it("serves registered schema documents by exact ID without an open project", async () => {
	const { port } = await createMcpHarness();
	const client = await connectMcpClient(port);
	const readSchemaTextFn = async (id: string) =>
		toolTextFn(
			await client.callTool({
				name: "schema",
				arguments: {
					id,
				},
			}),
		);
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
	expect(toolJsonFn(summary)).toMatchObject({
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
