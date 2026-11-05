import type { ConditionDraft } from "~/condition/type/ConditionDraft";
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
		icon: z.string(),
		introduction: z.string(),
		hero: IdSchema,
		avatars: z
			.object({
				"avatar-01": z.string(),
				"avatar-02": z.string(),
				"avatar-03": z.string(),
				"avatar-04": z.string(),
				"avatar-05": z.string(),
				"avatar-06": z.string(),
				"avatar-07": z.string(),
				"avatar-08": z.string(),
			})
			.strict(),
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
	export type Draft = Omit<Type, "spaces"> & {
		spaces: (Omit<Type["spaces"][number], "conditions"> & {
			conditions: ConditionDraft[];
		})[];
	};
}
