import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";

export const SaveKeySchema = z.strictObject({
	packageId: OpaqueIdSchema,
});
