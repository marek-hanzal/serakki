import { Effect } from "effect";
import { z } from "zod";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { schemaDetailResolveDepthLimit } from "~studio/authoring-mcp/constant/schemaDetailResolveDepthLimit";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import type { createKnowledgeFx } from "~studio/authoring-mcp/fx/createKnowledgeFx";
import { readSchemaDetailTextFx } from "~studio/authoring-mcp/fx/readSchemaDetailTextFx";
import { KnowledgeInputSchema } from "~studio/authoring-mcp/schema/KnowledgeInputSchema";
import { KnowledgeSearchInputSchema } from "~studio/authoring-mcp/schema/KnowledgeSearchInputSchema";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import type { StudioMcpRepositoryRunPromiseFn } from "~studio/authoring-mcp/type/StudioMcpRepositoryRunPromiseFn";

const SchemaReadInputSchema = z
	.object({
		format: z.enum([
			"text",
			"json",
		]),
		pointer: z
			.string()
			.optional()
			.describe(
				"RFC 6901 JSON Pointer into the original schema document, selected before $ref expansion; for example /properties/input/items. Omitted or empty selects the whole document. Lookup does not follow $ref. A fragment omits parent constraints.",
			),
		resolveDepth: z
			.number()
			.int()
			.min(0)
			.max(schemaDetailResolveDepthLimit)
			.default(0)
			.describe(
				"Registered $ref expansion depth, 0–2. Zero preserves references; cycles and references at the depth limit remain unresolved.",
			),
		id: z
			.string()
			.min(1)
			.describe(
				"The exact case-sensitive schema ID named by a tool description or a returned $ref.",
			),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:schema-read-input",
		title: "Schema detail tool input",
		description: "The exact registered schema identity to read.",
	});

/** Handbook and schema reads; both serve the listener's corpus without an open project. */
export const registerKnowledgeToolsFx = Effect.fn("registerKnowledgeToolsFx")(function* ({
	server,
	knowledge,
	schemas,
	schemaResources,
	runPromiseFn,
	runToolFn,
}: Pick<StudioMcpConfigTools, "server" | "runToolFn"> & {
	readonly knowledge: createKnowledgeFx.Result;
	readonly schemas: Readonly<Record<string, unknown>>;
	readonly schemaResources: readonly {
		readonly id: string;
		readonly uri: string;
	}[];
	readonly runPromiseFn: StudioMcpRepositoryRunPromiseFn;
}) {
	for (const { topic, description, uri } of knowledge.topics) {
		const mimeType = "text/markdown";
		server.registerResource(
			topic,
			uri,
			{
				description,
				mimeType,
			},
			async (_, context) => {
				const { text } = await runPromiseFn(
					knowledge.readFx({
						topic,
					}),
					context.mcpReq.signal,
				);
				return {
					contents: [
						{
							uri,
							mimeType,
							text,
						},
					],
				};
			},
		);
	}
	server.registerTool(
		"knowledge",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read the overview, gameplay topic index, a complete focused subtopic (e.g. authoring-spaces), patterns, graph, board, or exact excerpts [{topic,startLine,endLine}]. Indexes return complete-topic calls in text and structuredContent.reads. knowledge_search returns exact section excerpt calls. Excerpt bounds are 1-based inclusive; choose topic or excerpts. Up to 12 ranges and 32 KiB; invalid reads fail without partial output. No open project needed.",
			inputSchema: yield* createCatalogInputSchemaFx(KnowledgeInputSchema),
		},
		async (input) =>
			runToolFn(
				knowledge.readFx(input).pipe(
					Effect.map(({ text, ...navigation }) =>
						navigation.reads.length === 0
							? text
							: {
									content: [
										{
											type: "text" as const,
											text,
										},
									],
									structuredContent: navigation,
								},
					),
				),
			),
	);
	server.registerTool(
		"knowledge_search",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Find handbook sections by goal using 1–6 independent English queries. Use Read or structuredContent.reads for the exact section, and the Full topic resource URI or matches[].topicUri for the complete guide. Up to 12 results and 8 KiB of text, with omissions reported. No open project needed.",
			inputSchema: yield* createCatalogInputSchemaFx(KnowledgeSearchInputSchema),
		},
		async (input) =>
			runToolFn(
				knowledge.searchFx(input).pipe(
					Effect.map(({ text, ...navigation }) => ({
						content: [
							{
								type: "text" as const,
								text,
							},
						],
						structuredContent: navigation,
					})),
				),
			),
	);
	for (const { id, uri } of schemaResources) {
		const mimeType = "application/schema+json";
		server.registerResource(
			id,
			uri,
			{
				mimeType,
			},
			async (_, context) => {
				const text = await runPromiseFn(
					readSchemaDetailTextFx(schemas, id),
					context.mcpReq.signal,
				);
				return {
					contents: [
						{
							uri,
							mimeType,
							text,
						},
					],
				};
			},
		);
	}
	server.registerTool(
		"schema",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Inspect a registered schema by exact id. Complete JSON documents are also MCP resources named by their schema IDs. Required format: text or json. Optional RFC 6901 pointer selects before resolveDepth 0–2 expansion; fragments omit parent constraints and text required/optional labels are local. Remaining refs retain identity. Invalid paths or source/output above 64 KiB fail; narrow pointer/depth. No open project needed.",
			inputSchema: yield* createCatalogInputSchemaFx(SchemaReadInputSchema),
		},
		async ({ id, resolveDepth, pointer, format }) =>
			runToolFn(readSchemaDetailTextFx(schemas, id, resolveDepth, pointer, format)),
	);
}, Effect.uninterruptible);
