import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { StartSchema } from "~/game-start/schema/StartSchema";
import { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { StudioProjectSizeSchema } from "~/project-authoring/schema/StudioProjectSizeSchema";

export const ProjectFormSchema = z
	.object({
		title: TitleSchema,
		runtime: GameRuntimeEnumSchema,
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
		board: StudioProjectSizeSchema,
		templates: z.array(TemplateSchema),
		start: StartSchema,
	})
	.strict();

export type ProjectFormSchema = typeof ProjectFormSchema;

export namespace ProjectFormSchema {
	export type Type = z.infer<ProjectFormSchema>;
}
