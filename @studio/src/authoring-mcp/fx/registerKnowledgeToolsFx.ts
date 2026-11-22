import { Effect } from "effect";
import { z } from "zod";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { schemaDetailResolveDepthLimit } from "~studio/authoring-mcp/constant/schemaDetailResolveDepthLimit";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { readKnowledgeFx } from "~studio/authoring-mcp/fx/readKnowledgeFx";
import { readSchemaDetailTextFx } from "~studio/authoring-mcp/fx/readSchemaDetailTextFx";
import { KnowledgeInputSchema } from "~studio/authoring-mcp/schema/KnowledgeInputSchema";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";

const SchemaReadInputSchema = z
	.object({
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

/** Handbook Markdown and schema JSON are complete documents; neither carries an envelope or token. */
const readTextResultFn = (text: string) => ({
	content: [
		{
			type: "text" as const,
			text,
		},
	],
});

/** Handbook and schema reads; both serve bundled documents without an open project. */
export const registerKnowledgeToolsFx = Effect.fn("registerKnowledgeToolsFx")(function* ({
	server,
	schemas,
	runToolFn,
}: Pick<StudioMcpConfigTools, "server" | "runToolFn"> & {
	readonly schemas: Readonly<Record<string, unknown>>;
}) {
	server.registerTool(
		"knowledge",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				'Read the Serakki handbook as plain Markdown. No arguments: the overview with an index of every topic and its sections. topic reads one complete topic; section narrows it to one heading with its subsections, matched case-insensitively by title or trailing heading path ("A > B"). An unknown section fails listing the topic\'s headings. No open project needed.',
			inputSchema: yield* createCatalogInputSchemaFx(KnowledgeInputSchema),
		},
		async (input) => runToolFn(readKnowledgeFx(input).pipe(Effect.map(readTextResultFn))),
	);
	server.registerTool(
		"schema",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read a registered JSON Schema document by exact id as compact JSON. Optional RFC 6901 pointer selects before resolveDepth 0–2 expansion; fragments omit parent constraints. Remaining refs retain identity. Invalid paths or source/output above 64 KiB fail; narrow pointer/depth. An unknown id suggests up to three schema calls. No open project needed.",
			inputSchema: yield* createCatalogInputSchemaFx(SchemaReadInputSchema),
		},
		async ({ id, resolveDepth, pointer }) =>
			runToolFn(
				readSchemaDetailTextFx(schemas, id, resolveDepth, pointer).pipe(
					Effect.map(readTextResultFn),
				),
			),
	);
}, Effect.uninterruptible);
