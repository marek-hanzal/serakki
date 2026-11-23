import { z } from "zod";
import { ProjectRecordSchema } from "~studio/project-authoring/schema/ProjectRecordSchema";
import { materializeProjectRecordFn } from "~studio/project-authoring/fn/materializeProjectRecordFn";
import { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";

const commitTransportSchema = ProjectRecordSchema.safeExtend({
	resources: ResourceProjectionSchema.array(),
	previousRevision: z.number().int().nonnegative(),
}).refine(({ previousRevision, revision }) => previousRevision < revision, {
	message: "previousRevision must precede revision.",
	path: [
		"previousRevision",
	],
});

const materializeCommitFn = (transport: z.infer<typeof commitTransportSchema>) => {
	const resources: ReadonlyArray<z.infer<typeof ResourceProjectionSchema>> = transport.resources;
	return {
		...materializeProjectRecordFn(transport),
		resources,
		previousRevision: transport.previousRevision,
	};
};

export const ProjectCommitPayloadSchema = commitTransportSchema.transform(materializeCommitFn);

export type ProjectCommitPayloadSchema = typeof ProjectCommitPayloadSchema;

export namespace ProjectCommitPayloadSchema {
	export type Type = z.infer<ProjectCommitPayloadSchema>;
}
