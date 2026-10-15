import { z } from "zod";
import { PostgresProjectResourceLocationSchema } from "./PostgresProjectResourceLocationSchema";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRecordSchema } from "~/project-authoring/schema/ProjectRecordSchema";
import { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { NoteSchema } from "~/project-note/schema/NoteSchema";

export const PostgresProjectStateSchema = z
	.strictObject({
		record: ProjectRecordSchema,
		resources: z.array(ProjectResourceSchema),
		notes: z.array(NoteSchema).readonly(),
		locations: z.array(PostgresProjectResourceLocationSchema).readonly(),
	})
	.transform(({ record, resources, notes, locations }) => {
		const project: ProjectPayloadSchema.Type = ProjectPayloadSchema.parse({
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
	export interface Seed {
		readonly project: ProjectPayloadSchema.Type;
		readonly notes: readonly NoteSchema.Type[];
		readonly resources: readonly PostgresProjectResourceLocationSchema.Type[];
	}
}
