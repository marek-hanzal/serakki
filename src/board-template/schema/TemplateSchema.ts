import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { TemplateLayoutSchema } from "./TemplateLayoutSchema";

/** A reusable authored board owns its dimensions and has no world-space identity. */
export const TemplateSchema = TemplateLayoutSchema.safeExtend({
	uid: IdSchema.describe("The immutable identity of this board template."),
	title: TitleSchema,
	atmosphereUid: IdSchema.describe("The Atmosphere used whenever this Template is active."),
	...SizeSchema.shape,
	board: TemplateLayoutSchema.shape.board.unwrap(),
}).meta({
	...TemplateLayoutSchema.meta(),
	id: "TemplateSchema",
	description:
		"An authored space-less board template with its own dimensions. JSON Schema describes structure; canonical parsing also requires cells inside the dimensions and distinct cell coordinates.",
});

export type TemplateSchema = typeof TemplateSchema;
export namespace TemplateSchema {
	export type Type = z.infer<TemplateSchema>;
}
