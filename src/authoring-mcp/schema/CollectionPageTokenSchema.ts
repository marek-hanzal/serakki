import { IdSchema } from "~/game-value/schema/IdSchema";

export const CollectionPageTokenSchema = IdSchema.optional().describe(
	"Publication token from Previous or Continue. On STALE_PROJECT_SNAPSHOT, pass structuredContent.restart to callTool for page 1 with the same filters.",
);
