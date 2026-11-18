import { z } from "zod";
import { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";

/** Exact native receipts admitted by desktop and WASM execution. */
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
			error: EngineErrorSchema,
		}),
	]),
	coreMs: z.number().finite().nonnegative().optional(),
});

export type NativeCommandReplySchema = typeof NativeCommandReplySchema;
export namespace NativeCommandReplySchema {
	export type Type = z.infer<NativeCommandReplySchema>;
}
