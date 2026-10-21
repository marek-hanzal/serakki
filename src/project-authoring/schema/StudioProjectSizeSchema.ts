import { z } from "zod";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { StudioProjectSizeMax } from "~/project-authoring/constant/StudioProjectSizeMax";

export const StudioProjectSizeSchema = SizeSchema.extend({
	height: SizeSchema.shape.height.max(StudioProjectSizeMax),
	width: SizeSchema.shape.width.max(StudioProjectSizeMax),
});

export type StudioProjectSizeSchema = typeof StudioProjectSizeSchema;

export namespace StudioProjectSizeSchema {
	export type Type = z.infer<StudioProjectSizeSchema>;
}
