import { z } from "zod";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

const codeSchema = z.literal(Object.values(EngineErrorCode));
const { reason, jobIds, ...numericFields } = Skb3.FailureField;
const referenceSchema = z.union([
	z.tuple([
		z.literal(Object.values(numericFields)),
		z.number().int().nonnegative(),
	]),
	z.tuple([
		z.literal(reason),
		z.string(),
	]),
	z.tuple([
		z.literal(jobIds),
		z.tuple([
			RuntimeIdSchema,
		]),
	]),
]);

/** Admit the exact decoded wire value for either SKB3 error envelope. */
export const EngineErrorSchema = z.union([
	z
		.tuple([
			codeSchema,
			referenceSchema,
		])
		.rest(referenceSchema),
	z.strictObject({
		code: codeSchema,
	}),
	z.strictObject({
		code: z.literal(EngineErrorCode.InteractionUnavailableError),
		interactionUid: IdSchema,
		branch: z.enum([
			"dragged",
			"target",
		]),
		detail: z.unknown(),
	}),
	z.strictObject({
		code: z.literal(EngineErrorCode.RuntimeInvalidError),
		result: z.unknown(),
	}),
]);

export type EngineErrorSchema = typeof EngineErrorSchema;
export namespace EngineErrorSchema {
	export type Type = z.infer<EngineErrorSchema>;
}
