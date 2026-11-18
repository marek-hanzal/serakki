import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";

export const McpProjectContextSchema = z.strictObject({
	projectId: OpaqueIdSchema,
});
