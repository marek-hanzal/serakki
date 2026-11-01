import { z } from "zod";

/** Classification of one explicit Line use for authored Graph discovery; a shared definition has no trigger. */
export const LineTriggerEnumSchema = z.enum([
	"manual",
	"clock-interval",
	"item-termination",
	"condition",
	"merge",
]);

export type LineTriggerEnumSchema = typeof LineTriggerEnumSchema;

export namespace LineTriggerEnumSchema {
	export type Type = z.infer<LineTriggerEnumSchema>;
}
