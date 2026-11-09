import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const GameIdentitySchema = z
	.object({
		packageId: IdSchema,
	})
	.strict();
