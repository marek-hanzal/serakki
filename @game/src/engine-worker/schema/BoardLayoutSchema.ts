import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/** A pinned Board's geometry and ordered occupants with their authored titles. */
export const BoardLayoutSchema = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("not-found"),
		space: NonNegativeIntegerSchema,
	}),
	z.strictObject({
		kind: z.literal("ready"),
		space: RuntimeIdSchema,
		spaceUid: IdSchema,
		current: z.boolean(),
		width: z.number().int().positive(),
		height: z.number().int().positive(),
		mask: z.array(PositionSchema),
		items: z.array(
			z.strictObject({
				itemId: RuntimeIdSchema,
				itemUid: IdSchema,
				title: z.string(),
				position: PositionSchema,
			}),
		),
	}),
]);
