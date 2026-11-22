import { afterEach, expect, it } from "vitest";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";
import { toolJsonFn, toolTextFn } from "./support/toolText";

afterEach(cleanupMcpHarnesses);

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
