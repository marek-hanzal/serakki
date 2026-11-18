import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";

export const GameIdentitySchema = z
	.object({
		packageId: OpaqueIdSchema,
	})
	.strict();
