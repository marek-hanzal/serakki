import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";
const MovedActorSchema = z
	.object({
		itemId: RuntimeIdSchema,
		revision: RevisionSchema,
		previousLocation: BoardLocationSchema,
		location: BoardLocationSchema,
	})
	.strict();
const InteractedActorSchema = z
	.object({
		itemId: RuntimeIdSchema,
		previousRevision: RevisionSchema,
		previousLocation: BoardLocationSchema,
		current: z
			.object({
				itemId: RuntimeIdSchema,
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
				kind: z.literal("interaction"),
				interactionUid: IdSchema,
				on: z.enum([
					"apply",
					"receive",
				]),
				source: InteractedActorSchema,
				target: InteractedActorSchema.extend({
					itemUid: IdSchema,
				}),
			})
			.strict(),
		z
			.object({
				kind: z.literal("ignored"),
				reason: z.literal("same-location"),
				itemId: RuntimeIdSchema,
				location: BoardLocationSchema,
			})
			.strict(),
		z
			.object({
				kind: z.literal("reject"),
				reason: z.enum(DropItemRejectedReason),
				itemId: RuntimeIdSchema,
				targetItemId: RuntimeIdSchema.optional(),
			})
			.strict(),
	])
	.meta({
		id: "DropItemResultSchema",
		description: "Exact player drop result across the renderer serialization boundary.",
	});

export type DropItemResultSchema = typeof DropItemResultSchema;

export namespace DropItemResultSchema {
	export type Type = z.infer<DropItemResultSchema>;
}
