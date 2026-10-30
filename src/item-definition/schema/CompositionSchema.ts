import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";

/** One or two Material references in authoritative back-to-front order. */
export const CompositionSchema = z
	.union([
		z.tuple([
			IdSchema,
		]),
		z.tuple([
			IdSchema,
			IdSchema,
		]),
	])
	.meta({
		id: "item.CompositionSchema",
		description: "A one- or two-layer Material composition in back-to-front order.",
	});

export type CompositionSchema = typeof CompositionSchema;

export namespace CompositionSchema {
	export type Type = z.infer<CompositionSchema>;
}
