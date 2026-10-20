import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { SourceActionSchema } from "~/item-merge/schema/SourceActionSchema";
import { TargetEffectSchema } from "~/item-merge/schema/TargetEffectSchema";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
const MovedActorSchema = z
	.object({
		itemId: IdSchema,
		revision: RevisionSchema,
		previousLocation: BoardLocationSchema,
		location: BoardLocationSchema,
	})
	.strict();
const MergedActorSchema = z
	.object({
		itemId: IdSchema,
		previousRevision: RevisionSchema,
		previousLocation: BoardLocationSchema,
		current: z
			.object({
				itemId: IdSchema,
				itemUid: IdSchema,
				revision: RevisionSchema,
				location: BoardLocationSchema,
			})
			.strict()
			.nullable(),
	})
	.strict();
export const DropItemResultSchema = z
	.discriminatedUnion("kind", [
		MovedActorSchema.extend({
			kind: z.literal("move"),
		}),
		z
			.object({
				kind: z.literal("swap"),
				source: MovedActorSchema,
				target: MovedActorSchema,
			})
			.strict(),
		z
			.object({
				kind: z.literal("merge"),
				action: SourceActionSchema,
				effect: TargetEffectSchema,
				resultItemUid: IdSchema.optional(),
				source: MergedActorSchema,
				target: MergedActorSchema.extend({
					itemUid: IdSchema,
				}),
			})
			.strict(),
		z
			.object({
				kind: z.literal("ignored"),
				reason: z.literal("same-location"),
				itemId: IdSchema,
				location: BoardLocationSchema,
			})
			.strict(),
		z
			.object({
				kind: z.literal("reject"),
				reason: z.enum(DropItemRejectedReason),
				itemId: IdSchema,
				targetItemId: IdSchema.optional(),
			})
			.strict(),
	])
	.meta({
		id: "DropItemResultSchema",
		description: "Exact player drop result across the renderer serialization boundary.",
	}) satisfies z.ZodType<DropItemResult>;
export type DropItemResultSchema = typeof DropItemResultSchema;
export namespace DropItemResultSchema {
	export type Type = z.infer<DropItemResultSchema>;
}
