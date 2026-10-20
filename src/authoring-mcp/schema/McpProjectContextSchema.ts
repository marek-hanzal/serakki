import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const McpProjectContextSchema = z.strictObject({
	projectId: IdSchema,
});

export type McpProjectContextSchema = typeof McpProjectContextSchema;
export namespace McpProjectContextSchema {
	export type Type = z.infer<McpProjectContextSchema>;
}
