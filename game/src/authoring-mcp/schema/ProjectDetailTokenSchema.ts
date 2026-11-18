import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

export const ProjectDetailTokenSchema = OpaqueIdSchema.optional().describe(
	"Publication token from the Read or Preview call. On STALE_PROJECT_SNAPSHOT, run structuredContent.restart to discover current values.",
);
