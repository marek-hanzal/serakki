import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { z } from "zod";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { ProjectSqlQuerySchema } from "~studio/project-sql/schema/ProjectSqlQuerySchema";
import type { ProjectSql } from "~studio/project-sql/type/ProjectSql";

export const registerSqlToolsFx = Effect.fn("registerSqlToolsFx")(function* ({
	server,
	executeSqlFx,
	runToolFn,
}: {
	readonly server: McpServer;
	readonly executeSqlFx: (command: ProjectSql.Command) => Effect.Effect<string, unknown>;
	readonly runToolFn: (
		effect: Effect.Effect<string, unknown>,
		signal?: AbortSignal,
	) => Promise<CallToolResult>;
}) {
	server.registerTool(
		"sql_schema",
		{
			description:
				"Start SQL discovery here: text documentation of all analytical tables, columns, joins, row meanings, units, limits and example queries. Requires an open project; lazily builds its SQLite WASM projection. SQL inspects authored GameConfig only, never live Board state.",
			inputSchema: yield* createCatalogInputSchemaFx(z.object({}).strict()),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (_input, context) =>
			runToolFn(
				executeSqlFx({
					kind: "schema",
				}),
				context.mcpReq.signal,
			),
	);
	for (const [name, format, description] of [
		[
			"sql",
			"text",
			"Run one parameterized read-only SQLite statement over the accepted project configuration; returns a text table with project/revision and row count. Read sql_schema first. Use ? placeholders + params; LIMIT and explicit ORDER BY. No writes or PRAGMAs; max 1000 rows/256 KiB/5 seconds. Exceeded limits fail without partial results.",
		],
		[
			"sql_json",
			"jsonl",
			"Run the same read-only SQL as sql, returning pure JSONL TEXT: one object per result row, no document wrapper, header or Markdown. Empty results are empty text. Read sql_schema first. Alias duplicate column names. JSON columns remain strings; large integers are decimal strings and BLOBs hex. To include snapshot identity select project_id,revision from project in the same query. Max 1000 rows/256 KiB/5 seconds; overflow fails without partial results.",
		],
	] as const) {
		server.registerTool(
			name,
			{
				description,
				inputSchema: yield* createCatalogInputSchemaFx(ProjectSqlQuerySchema),
				annotations: StudioToolAnnotations.readOnly,
			},
			async (input, context) =>
				runToolFn(
					executeSqlFx({
						kind: "query",
						format,
						...ProjectSqlQuerySchema.parse(input),
					}),
					context.mcpReq.signal,
				),
		);
	}
}, Effect.uninterruptible);
