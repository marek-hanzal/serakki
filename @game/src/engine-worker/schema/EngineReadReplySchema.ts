import { z } from "zod";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** The native envelope of every query and control reply except `publication.*` and `checkpoint.save`. */
export const EngineReadReplySchema = z.strictObject({
	readSequence: NonNegativeIntegerSchema,
	identityCursor: NonNegativeIntegerSchema,
	value: z.unknown(),
});
