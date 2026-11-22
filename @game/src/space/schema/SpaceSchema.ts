import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { DescriptionSchema } from "~/game-value/schema/DescriptionSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { SpaceLayoutSchema } from "./SpaceLayoutSchema";
import { SpaceMaskSchema } from "./SpaceMaskSchema";

/** A reusable authored board owns its dimensions and has no world-space identity. */
export const SpaceSchema = SpaceLayoutSchema.safeExtend({
	uid: IdSchema.describe("The immutable identity of this board definition."),
	title: TitleSchema,
	description: DescriptionSchema.optional().describe(
		"The optional player-facing text that introduces this Space wherever Game presents it on its own.",
	),
	atmosphereUid: IdSchema.describe("The Atmosphere used whenever this Space is active."),
	...SizeSchema.shape,
	mask: SpaceMaskSchema.default([]),
	board: SpaceLayoutSchema.shape.board.unwrap(),
}).meta({
	...SpaceLayoutSchema.meta(),
	id: "SpaceSchema",
	description:
		"A named Space definition owns its Board geometry, initial contents and Atmosphere. Gameplay logic belongs to Items.",
});
