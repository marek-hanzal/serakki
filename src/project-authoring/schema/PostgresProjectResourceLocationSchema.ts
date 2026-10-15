import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const PostgresProjectResourceLocationSchema = z.strictObject({
	uid: IdSchema,
	version: z.string().min(1),
	url: z.string().min(1),
});
export type PostgresProjectResourceLocationSchema = typeof PostgresProjectResourceLocationSchema;
export namespace PostgresProjectResourceLocationSchema {
	export type Type = z.infer<PostgresProjectResourceLocationSchema>;
}
