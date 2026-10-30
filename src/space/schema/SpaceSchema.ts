import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { SpaceLayoutSchema } from "./SpaceLayoutSchema";
import { SpaceMaskSchema } from "./SpaceMaskSchema";

/** A reusable authored board owns its dimensions and has no world-space identity. */
export const SpaceSchema = SpaceLayoutSchema.safeExtend({
	uid: IdSchema.describe("The immutable identity of this board definition."),
	title: TitleSchema,
	atmosphereUid: IdSchema.describe("The Atmosphere used whenever this Space is active."),
	...SizeSchema.shape,
	mask: SpaceMaskSchema.default([]),
	board: SpaceLayoutSchema.shape.board.unwrap(),
}).meta({
	...SpaceLayoutSchema.meta(),
	id: "SpaceSchema",
	description:
		"A named Space with dimensions and a disabled-cell mask. Canonical parsing requires distinct in-bounds mask coordinates, at least one enabled cell, and distinct initial Items on enabled cells.",
});

export type SpaceSchema = typeof SpaceSchema;
export namespace SpaceSchema {
	export type Type = z.infer<SpaceSchema>;
}
