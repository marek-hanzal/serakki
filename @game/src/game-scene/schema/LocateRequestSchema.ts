import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LocatedItemSchema } from "~/game-scene/schema/LocatedItemSchema";

export const LocateRequestSchema = z.strictObject({
	space: BoardLocationSchema.shape.space,
	spaceUid: IdSchema,
	itemUid: IdSchema,
	itemId: RuntimeIdSchema.optional(),
	near: z.strictObject({
		x: z.number(),
		y: z.number(),
	}),
	// The caller owns callback execution; this boundary only admits a callable and supplies typed data.
	replyFn: z.custom<(location: LocatedItemSchema.Type | null) => void>(
		(value) => typeof value === "function",
	),
});

export type LocateRequestSchema = typeof LocateRequestSchema;
export namespace LocateRequestSchema {
	export type Type = z.infer<LocateRequestSchema>;
}
