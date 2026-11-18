import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/** One initialized instance owns its creation address and independently resettable definition. */
export const SpaceInstanceSchema = z
	.strictObject({
		id: RuntimeIdSchema,
		ownerId: RuntimeIdSchema.or(z.literal(0)),
		creatingDef: IdSchema,
		activeDef: IdSchema,
	})
	.meta({
		id: "SpaceInstanceSchema",
		description:
			"One initialized global or Item-owned Space; zero owner denotes a global instance.",
	});

export type SpaceInstanceSchema = typeof SpaceInstanceSchema;

export namespace SpaceInstanceSchema {
	export type Type = z.infer<SpaceInstanceSchema>;
}
