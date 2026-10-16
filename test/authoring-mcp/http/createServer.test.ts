import { Effect } from "effect";
import { match } from "ts-pattern";
import { afterEach, describe, expect, it } from "vitest";

import type { createEditorMcpOwnershipFx } from "~/authoring-mcp/http/createEditorMcpOwnershipFx";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	expectNamedJsonSchemaGraph,
	isJsonSchemaRecord,
} from "~test/support/expectNamedJsonSchemaGraph";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

describe("editor MCP server", () => {
	it("publishes the modern tool catalog and rejects calls without project context", async () => {
		const { ownership, port } = await createMcpHarness();
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		expect(client.getProtocolEra()).toBe("modern");
		expect(client.getServerVersion()).toMatchObject({
			name: "serakki-editor",
			version: SerakkiAppVersion,
		});
		const tools = await client.listTools();
		expect(tools.tools.map(({ name }) => name)).toEqual([
			"board_command",
			"board_snapshot",
			"runtime_snapshot",
			"runtime_instances_json",
			"line_status",
			"knowledge",
			"knowledge_search",
			"schema",
			"create_item",
			"edit_item",
			"edit_items",
			"create_item_line",
			"replace_item_line",
			"delete_item_line",
			"edit_item_lines",
			"item_line_order",
			"audio_collection",
			"project_json",
			"edit_project",
			"edit_project_layout",
			"set_start_space",
			"remove_start_space",
			"validate_project",
			"rename_item",
			"item_delete_impact",
			"delete_item",
			"template_collection",
			"template_read",
			"create_template",
			"edit_template",
			"edit_template_cells",
			"delete_template",
			"project",
			"refresh_project",
			"delete_resource",
			"item_collection",
			"artwork_collection",
			"rename_artwork",
			"artwork_import",
			"artwork_preview",
			"artwork_atlas",
			"note_collection",
			"note_detail",
			"create_note",
			"edit_note",
			"delete_note",
			"item_read",
			"items_json",
			"item_lines",
			"item_lines_json",
			"item_line_json",
			"graph_schema_json",
			"graph_audit",
			"graph_search",
			"graph_connections",
			"graph_operations",
			"graph_path",
			"graph_flow",
			"graph_traverse",
			"graph_batch",
			"graph_operations_json",
		]);
		const artworkCollectionSchema = tools.tools.find(
			({ name }) => name === "artwork_collection",
		)?.inputSchema;
		expect(artworkCollectionSchema?.properties).toMatchObject({
			filter: {
				$ref: "#/$defs/ArtworkCollectionFilterSchema",
			},
			page: expect.any(Object),
			limit: expect.any(Object),
			query: expect.any(Object),
		});
		const artworkImport = tools.tools.find(({ name }) => name === "artwork_import");
		expect(artworkImport?._meta).toMatchObject({
			"openai/fileParams": [
				"file",
			],
		});
		expect(artworkImport?.inputSchema.required).toEqual([
			"file",
			"revision",
		]);
		expect(artworkImport?.inputSchema.properties?.file).toMatchObject({
			type: "object",
			required: [
				"download_url",
				"file_id",
			],
			properties: {
				download_url: {
					type: "string",
				},
				file_id: {
					type: "string",
				},
				mime_type: {
					type: "string",
				},
				file_name: {
					type: "string",
				},
			},
		});
		const artworkCollectionDefinitions = isJsonSchemaRecord(artworkCollectionSchema?.$defs)
			? artworkCollectionSchema.$defs
			: {};
		expect(artworkCollectionDefinitions.ArtworkCollectionFilterSchema).toMatchObject({
			enum: [
				"all",
				"unused",
			],
			type: "string",
		});
		const jsonInputToolNames = new Set([
			"create_template",
			"edit_template",
			"edit_template_cells",
			"create_item",
			"edit_item",
			"edit_items",
			"create_item_line",
			"replace_item_line",
			"delete_item_line",
			"edit_item_lines",
			"edit_project",
		]);
		for (const tool of tools.tools.filter(({ name }) => jsonInputToolNames.has(name))) {
			expectNamedJsonSchemaGraph(tool.inputSchema, {
				id: "urn:serakki:schema:mcp:json-tool-input",
				documentedDefinitions: false,
			});
			expect(tool.inputSchema).toMatchObject({
				additionalProperties: false,
				properties: {
					input: {
						minLength: 1,
						type: "string",
					},
				},
				required: [
					"input",
				],
			});
			expect(tool.description).toContain(
				`urn:serakki:schema:mcp:${tool.name.replaceAll("_", "-")}-input`,
			);
		}
		tools.tools
			.filter(({ name }) => !jsonInputToolNames.has(name))
			.forEach(({ inputSchema, name }) => {
				const expectedId = match(name)
					.with("schema", () => "urn:serakki:schema:mcp:schema-read-input")
					.otherwise(
						(name) => `urn:serakki:schema:mcp:${name.replaceAll("_", "-")}-input`,
					);
				expectNamedJsonSchemaGraph(inputSchema, {
					id: expectedId,
					documentedDefinitions: false,
				});
			});
		expect(
			tools.tools.find(({ name }) => name === "validate_project")?.inputSchema.properties,
		).toMatchObject({
			includeWarnings: {
				default: true,
				type: "boolean",
			},
		});
		const missing = await client.callTool({
			name: "project",
			arguments: {},
		});
		expect(missing).toMatchObject({
			isError: true,
			content: [
				{
					text: "Editor operation failed: No editor project is currently open. Open a project in Serakki before using editor tools.",
					type: "text",
				},
			],
		});
	});

	it("serves the active project and clears only the matching context", async () => {
		const runtimeToolResults: string[] = [];
		const runPromiseFn: createEditorMcpOwnershipFx.Props["runPromiseFn"] = async (effect) => {
			const result = await Effect.runPromise(effect);
			if (typeof result === "string") runtimeToolResults.push(result);
			return result;
		};
		const { ownership, port, repository } = await createMcpHarness(runPromiseFn);
		await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: {
					...editorTestPayload.config,
					meta: {
						...editorTestPayload.config.meta,
						id: "project-context",
					},
				},
				resources: [
					...editorTestPayload.resources,
					{
						...editorTestPayload.resources.find(({ type }) => type === "artwork")!,
						uid: "cow",
					},
					{
						...editorTestPayload.resources.find(({ type }) => type === "artwork")!,
						uid: "cow-farm",
					},
				],
			}),
		);
		ownership.setProjectContextFn("project-context");
		ownership.clearProjectContextFn("another-project");
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		const project = await client.callTool({
			name: "project",
			arguments: {},
		});
		const artwork = await client.callTool({
			name: "artwork_collection",
			arguments: {
				query: "cow",
			},
		});
		const rejectedLegacyPagination = await client.callTool({
			name: "artwork_collection",
			arguments: {
				pageSize: 1,
			},
		});
		expect(project.content).toMatchObject([
			{
				text: expect.stringContaining("Project ID: project-context"),
			},
		]);
		expect(artwork.content).toMatchObject([
			{
				text: expect.stringMatching(
					/- Type: artwork\n  UID: cow\n  Title: cow\n\n- Type: artwork\n  UID: cow-farm\n  Title: cow-farm/,
				),
			},
		]);
		expect(rejectedLegacyPagination).toMatchObject({
			isError: true,
			content: [
				{
					text: expect.stringContaining('Unrecognized key: "pageSize"'),
				},
			],
		});
		expect(runtimeToolResults).toEqual([
			expect.stringContaining("Project ID: project-context"),
			expect.stringContaining("UID: cow"),
		]);
		ownership.clearProjectContextFn("project-context");
		expect(ownership.readProjectContextFn()).toBeUndefined();
	});
});
