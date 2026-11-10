import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const McpProjectContextSchema = z.strictObject({
	projectId: IdSchema,
});
