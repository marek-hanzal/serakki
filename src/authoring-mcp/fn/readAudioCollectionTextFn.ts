import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";

import type { AudioCollectionInputSchema } from "~/authoring-mcp/schema/AudioCollectionInputSchema";

/** Uses the audio library's UID/title search terms and canonical fuzzy ranking. */
export const readAudioCollectionTextFn = (
	project: ProjectPayloadSchema.Type,
	input: AudioCollectionInputSchema.Type,
): string => {
	const { type } = input;
	const resources = project.resources.filter((resource) => resource.type === type);
	const matches = createFuzzySearchFn({
		candidates: resources.map((resource) => ({
			value: resource,
			terms: [
				resource.uid,
				resource.title,
			],
		})),
	})(input.query ?? "");
	const page = matches.slice((input.page - 1) * input.limit, input.page * input.limit);
	return [
		`${type === "music" ? "Music" : "SFX"} collection`,
		`Project ID: ${project.projectId}`,
		`Revision: ${project.revision}`,
		`Project resources: ${resources.length}`,
		`Matched resources: ${matches.length}`,
		`Page: ${input.page}`,
		`Total pages: ${Math.ceil(matches.length / input.limit)}`,
		`Limit: ${input.limit}`,
		`Returned resources: ${page.length}`,
		`Has next page: ${input.page * input.limit < matches.length}`,
		...page.map(
			(resource) =>
				`- Type: ${resource.type}\n  UID: ${resource.uid}\n  Title: ${resource.title}`,
		),
	].join("\n");
};
