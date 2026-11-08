import { z } from "zod";

/** JSON retains the distinction between an actual void result and a returned null value. */
export const RustMutationResultSchema = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("void"),
	}),
	z.strictObject({
		kind: z.literal("value"),
		value: z.unknown(),
	}),
]);
export type RustMutationResultSchema = typeof RustMutationResultSchema;
export namespace RustMutationResultSchema {
	export type Type = z.infer<RustMutationResultSchema>;
}
