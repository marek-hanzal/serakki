import { z } from "zod";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { EditorProjectSizeMax } from "~/project-authoring/constant/EditorProjectSizeMax";

export const EditorProjectSizeSchema = SizeSchema.extend({
	height: SizeSchema.shape.height.max(EditorProjectSizeMax),
	width: SizeSchema.shape.width.max(EditorProjectSizeMax),
});

export type EditorProjectSizeSchema = typeof EditorProjectSizeSchema;

export namespace EditorProjectSizeSchema {
	export type Type = z.infer<EditorProjectSizeSchema>;
}
