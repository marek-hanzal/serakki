import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRecordSchema } from "~/project-authoring/schema/ProjectRecordSchema";
import { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { NoteSchema } from "~/project-note/schema/NoteSchema";
import type { Project } from "~/project-authoring/type/Project";

const locationSchema = z.strictObject({
	uid: IdSchema,
	version: z.string().min(1),
	url: z.string().min(1),
});
export const PostgresProjectStateSchema = z
	.strictObject({
		record: ProjectRecordSchema,
		resources: z.array(ProjectResourceSchema),
		notes: z.array(NoteSchema).readonly(),
		locations: z.array(locationSchema).readonly(),
	})
	.transform(({ record, resources, notes, locations }) => {
		const project: Project = ProjectPayloadSchema.parse({
			...record,
			title: record.config.meta.title,
			resources,
		});
		return {
			project,
			notes,
			locations,
		};
	});
export type PostgresProjectStateSchema = typeof PostgresProjectStateSchema;
export namespace PostgresProjectStateSchema {
	export type Type = z.infer<PostgresProjectStateSchema>;
	export type Location = z.infer<typeof locationSchema>;
	export interface Seed {
		readonly project: Project;
		readonly notes: readonly NoteSchema.Type[];
		readonly resources: readonly Location[];
	}
}
