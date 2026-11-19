import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import { readStaleCollectionPageResultFn } from "~studio/authoring-mcp/fn/readStaleCollectionPageResultFn";
import type { CallToolResult } from "@modelcontextprotocol/server";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";

import { readCollectionPageCallsFn } from "~studio/authoring-mcp/fn/readCollectionPageCallsFn";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import type { AudioCollectionInputSchema } from "~studio/authoring-mcp/schema/AudioCollectionInputSchema";

/** Uses the audio library's UID/title search terms and canonical fuzzy ranking. */
export const readAudioCollectionResultFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	input: AudioCollectionInputSchema.Type,
): CallToolResult => {
	const stale = readStaleCollectionPageResultFn("audio_collection", input, project.token);
	if (stale !== undefined) return stale;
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
	const totalPages = Math.ceil(matches.length / input.limit);
	const { calls: navigation, pageLines } = readCollectionPageCallsFn(
		"audio_collection",
		input,
		project.token,
		totalPages,
	);
	const { previous, continue: next } = navigation;
	const text = [
		`${type === "music" ? "Music" : "SFX"} collection`,
		`Project ID: ${readSingleLineValueFn(project.projectId)}`,
		`Project resources: ${resources.length}`,
		`Matched resources: ${matches.length}`,
		`Page: ${input.page}`,
		`Total pages: ${totalPages}`,
		`Limit: ${input.limit}`,
		`Returned resources: ${page.length}`,
		`Has previous page: ${previous !== undefined}`,
		`Has next page: ${next !== undefined}`,
		...pageLines,
		...page.map(
			(resource) =>
				`- Type: ${resource.type}\n  UID: ${readSingleLineValueFn(resource.uid)}\n  Title: ${readSingleLineValueFn(resource.title)}`,
		),
		`Token: ${project.token}`,
	].join("\n");
	return readAuthoringTextResultFn(text, project.token, {
		...navigation,
		matches: page.map(({ uid, title, type }) => ({
			uid,
			title,
			type,
		})),
	});
};
