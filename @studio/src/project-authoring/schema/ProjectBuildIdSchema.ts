import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

export const ProjectBuildIdSchema = z
	.object({
		projectId: OpaqueIdSchema,
	})
	.strict();
