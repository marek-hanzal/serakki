import { z } from "zod";
import { CppErrorSchema } from "~/game-worker-shadow/schema/CppErrorSchema";
import { RustErrorSchema } from "~/game-worker-shadow/schema/RustErrorSchema";

/** Native values are diagnostic input until they exactly match the canonical TS projection. */
export const NativeCommandReplySchema = z.strictObject({
	sequence: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
	identityCursor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
	events: z.array(z.unknown()),
	outcome: z.discriminatedUnion("kind", [
		z.strictObject({
			kind: z.literal("ok"),
			result: z.unknown(),
		}),
		z.strictObject({
			kind: z.literal("error"),
			error: z.union([
				RustErrorSchema,
				CppErrorSchema,
			]),
		}),
	]),
	coreMs: z.number().finite().nonnegative().optional(),
});

export type NativeCommandReplySchema = typeof NativeCommandReplySchema;
export namespace NativeCommandReplySchema {
	export type Type = z.infer<NativeCommandReplySchema>;
}
