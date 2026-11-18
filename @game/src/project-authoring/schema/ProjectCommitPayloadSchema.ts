import { z } from "zod";
import { ProjectTransportSchema } from "~/project-authoring/schema/ProjectTransportSchema";
import { materializeProjectRecordFn } from "~/project-authoring/fn/materializeProjectRecordFn";
import { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

const commitTransportSchema = ProjectTransportSchema.safeExtend({
	resources: ProjectResourceSchema.array(),
	previousRevision: z.number().int().nonnegative(),
}).refine(({ previousRevision, revision }) => previousRevision < revision, {
	message: "previousRevision must precede revision.",
	path: [
		"previousRevision",
	],
});

const materializeCommitFn = (transport: z.infer<typeof commitTransportSchema>) => {
	const resources: ReadonlyArray<ProjectResourceSchema.Type> = transport.resources;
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
