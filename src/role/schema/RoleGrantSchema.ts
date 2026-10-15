import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const RoleGrantSchema = z.strictObject({
	user: IdSchema,
	role: IdSchema,
});

export type RoleGrantSchema = typeof RoleGrantSchema;

export namespace RoleGrantSchema {
	export type Type = z.infer<RoleGrantSchema>;
}
