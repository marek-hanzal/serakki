import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const SaveKeySchema = z.strictObject({
	packageId: IdSchema,
});
