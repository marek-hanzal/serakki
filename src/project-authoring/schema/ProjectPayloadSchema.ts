import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { z } from "zod";

import type { ProjectCommit } from "~/project-authoring/type/Project";
import { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import { ProjectRecordSchema } from "~/project-authoring/schema/ProjectRecordSchema";
import { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

// Preserve canonical record checks while adding transport-only display metadata.
const projectTransportSchema = ProjectRecordSchema.safeExtend({
	title: ProjectDescriptorSchema.shape.title,
}).refine(({ title, config }) => title === config.meta.title, {
	message: "Editor IPC metadata does not match the canonical project record.",
	path: [
		"title",
	],
});

const commitTransportSchema = projectTransportSchema
	.safeExtend({
		previousRevision: z.number().int().nonnegative(),
	})
	.refine(({ previousRevision, revision }) => previousRevision < revision, {
		message: "previousRevision must precede revision.",
		path: [
			"previousRevision",
		],
	});

const materializeProjectRecordFn = (record: ProjectRecordSchema.Type) => {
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

const materializeCommitFn = (transport: z.infer<typeof commitTransportSchema>): ProjectCommit => {
	return {
		...materializeProjectRecordFn(transport),
		previousRevision: transport.previousRevision,
	};
};

export const ProjectCommitPayloadSchema = commitTransportSchema.transform(materializeCommitFn);

export const ProjectPayloadSchema = projectTransportSchema
	.safeExtend({
		resources: ProjectResourceSchema.array(),
	})
	.transform((project) => ({
		...materializeProjectRecordFn(project),
		resources: project.resources
			.map((resource) => ({
				...resource,
			}))
			.sort((left, right) => left.uid.localeCompare(right.uid)),
	}));
