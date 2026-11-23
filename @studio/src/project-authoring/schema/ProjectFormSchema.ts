import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { StartSchema } from "~/game-start/schema/StartSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";

/** Project-level authored values; Space definitions belong to Space authoring. */
export const ProjectFormSchema = z
	.object({
		id: OpaqueIdSchema,
		title: TitleSchema,
		icon: IdSchema.or(z.literal(0)),
		introduction: z.string(),
		defaultSpaceSize: SizeSchema,
		start: StartSchema,
	})
	.strict();

export type ProjectFormSchema = typeof ProjectFormSchema;

export namespace ProjectFormSchema {
	export type Type = z.infer<ProjectFormSchema>;
}
