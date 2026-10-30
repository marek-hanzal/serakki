import { z } from "zod";

/** Authored visibility of an Item's progress on the Board. */
export const ItemProgressEnumSchema = z.enum([
	"hidden",
	"default",
]);

export type ItemProgressEnumSchema = typeof ItemProgressEnumSchema;

export namespace ItemProgressEnumSchema {
	export type Type = z.infer<ItemProgressEnumSchema>;
}
