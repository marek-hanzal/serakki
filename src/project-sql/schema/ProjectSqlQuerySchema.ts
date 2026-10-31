import { z } from "zod";

export const ProjectSqlQuerySchema = z
	.object({
		query: z
			.string()
			.min(1)
			.max(65_536)
			.describe("One read-only SQLite statement. Use ? placeholders and params for values."),
		params: z
			.array(
				z.union([
					z.string().max(262_144),
					z.number().finite(),
					z.boolean(),
					z.null(),
				]),
			)
			.max(128)
			.default([]),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:sql-input",
		title: "Project SQL query",
		description:
			"Read one disposable projection of the accepted project configuration. Discover tables and semantics with sql_schema first.",
	});

export type ProjectSqlQuerySchema = typeof ProjectSqlQuerySchema;
export namespace ProjectSqlQuerySchema {
	export type Type = z.infer<ProjectSqlQuerySchema>;
}
