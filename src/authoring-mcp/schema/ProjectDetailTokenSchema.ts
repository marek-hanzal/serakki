import { IdSchema } from "~/game-value/schema/IdSchema";

export const ProjectDetailTokenSchema = IdSchema.optional().describe(
	"Publication token from the Read or Preview call. On STALE_PROJECT_SNAPSHOT, run structuredContent.restart to discover current values.",
);
