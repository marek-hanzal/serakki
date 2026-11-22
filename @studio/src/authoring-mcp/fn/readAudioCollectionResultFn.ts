import type { CallToolResult } from "@modelcontextprotocol/server";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { readCollectionPageFn } from "~studio/authoring-mcp/fn/readCollectionPageFn";
import { readMcpJsonResultFn } from "~studio/authoring-mcp/fn/readMcpJsonResultFn";
import type { AudioCollectionInputSchema } from "~studio/authoring-mcp/schema/AudioCollectionInputSchema";

/** Uses the audio library's UID/title search terms and canonical fuzzy ranking. */
export const readAudioCollectionResultFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	input: AudioCollectionInputSchema.Type,
): CallToolResult => {
	const { entries, page } = readCollectionPageFn(
		"audio_collection",
		input,
		createFuzzySearchFn({
			candidates: project.resources
				.filter((resource) => resource.type === input.type)
				.map((resource) => ({
					value: resource,
					terms: [
						resource.uid,
						resource.title,
					],
				})),
		})(input.query ?? ""),
	);
	return readMcpJsonResultFn({
		token: project.token,
		...page,
		resources: entries.map(({ uid, title }) => ({
			uid,
			title,
		})),
	});
};
