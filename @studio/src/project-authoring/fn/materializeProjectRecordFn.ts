import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ProjectRecordSchema } from "~studio/project-authoring/schema/ProjectRecordSchema";

export const materializeProjectRecordFn = (record: ProjectRecordSchema.Type) => {
	return {
		projectId: record.projectId,
		title: record.config.meta.title,
		version: {
			...record.version,
		},
		createdAtMs: record.createdAtMs,
		updatedAtMs: record.updatedAtMs,
		revision: record.revision,
		config: prepareGameConfigFn(record.config),
	};
};
