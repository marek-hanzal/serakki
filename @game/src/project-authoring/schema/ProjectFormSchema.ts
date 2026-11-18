import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { StartSchema } from "~/game-start/schema/StartSchema";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { SpaceMaskSchema } from "~/space/schema/SpaceMaskSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";

export const ProjectFormSchema = z
	.object({
		title: TitleSchema,
		icon: IdSchema.or(z.literal(0)),
		introduction: z.string(),
		hero: IdSchema,
		defaultSpaceSize: SizeSchema,
		spaces: z.array(
			// Draft guides may occupy masked cells; createProjectFormSchema validates the saved config.
			z
				.object({
					...SpaceSchema.shape,
					mask: SpaceMaskSchema,
				})
				.strict(),
		),
		start: StartSchema,
	})
	.strict();

export type ProjectFormSchema = typeof ProjectFormSchema;

export namespace ProjectFormSchema {
	export type Type = z.infer<ProjectFormSchema>;
}
