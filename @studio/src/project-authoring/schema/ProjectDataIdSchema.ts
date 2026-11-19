import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

export const ProjectDataIdSchema = z
	.object({
		projectId: OpaqueIdSchema,
	})
	.strict();
