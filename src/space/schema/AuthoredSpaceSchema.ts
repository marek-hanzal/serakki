import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { z } from "zod";

/** Public world addresses are separate from item-owned Inventory rooms. */
export const AuthoredSpaceSchema = NonNegativeIntegerSchema.max(9_999).meta({
	id: "AuthoredSpaceSchema",
	description: "An authored world space from 0 through 9999.",
});
export type AuthoredSpaceSchema = typeof AuthoredSpaceSchema;
export namespace AuthoredSpaceSchema {
	export type Type = z.infer<AuthoredSpaceSchema>;
}
