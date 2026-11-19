import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import { readStaleCollectionPageResultFn } from "~studio/authoring-mcp/fn/readStaleCollectionPageResultFn";
import { formatMcpToolCallFn } from "~studio/authoring-mcp/fn/formatMcpToolCallFn";
import type { CallToolResult } from "@modelcontextprotocol/server";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

import { createArtworkSearchFn } from "~studio/artwork-authoring/fn/createArtworkSearchFn";
import { ArtworkAtlasMaxCells } from "~studio/authoring-mcp/constant/ArtworkAtlasMaxCells";
import { readCollectionPageCallsFn } from "~studio/authoring-mcp/fn/readCollectionPageCallsFn";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import type { ArtworkAtlasInputSchema } from "~studio/authoring-mcp/schema/ArtworkAtlasInputSchema";
import type { ArtworkCollectionInputSchema } from "~studio/authoring-mcp/schema/ArtworkCollectionInputSchema";

/** Filters, pages, and formats one artwork_collection response. */
export const readArtworkCollectionResultFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	input: ArtworkCollectionInputSchema.Type,
): CallToolResult => {
	const stale = readStaleCollectionPageResultFn("artwork_collection", input, project.token);
	if (stale !== undefined) return stale;
	const artwork = project.resources.filter(({ type }) => type === "artwork");
	const matches = createArtworkSearchFn({
		config: project.config,
		filter: input.filter,
		resources: artwork,
	})(input.query ?? "");
	const totalPages = Math.ceil(matches.length / input.limit);
	const pageArtwork = matches.slice((input.page - 1) * input.limit, input.page * input.limit);
	const { calls: navigation, pageLines } = readCollectionPageCallsFn(
		"artwork_collection",
		input,
		project.token,
		totalPages,
	);
	const { previous, continue: next } = navigation;
	const renderedArtwork = pageArtwork
		.map(
			({ uid, title }) =>
				`- Type: artwork\n  UID: ${readSingleLineValueFn(uid)}\n  Title: ${readSingleLineValueFn(title)}`,
		)
		.join("\n\n");
	const preview = {
		name: "artwork_atlas",
		arguments: {
			token: project.token,
			collection: {
				query: input.query,
				filter: input.filter,
				limit: input.limit,
			},
			artworks: pageArtwork.slice(0, ArtworkAtlasMaxCells).map(({ uid }) => ({
				artworkId: uid,
			})),
		} satisfies ArtworkAtlasInputSchema.Type,
	};
	const hasPreview = preview.arguments.artworks.length > 0;
	const text = [
		"Artwork collection",
		`Project ID: ${readSingleLineValueFn(project.projectId)}`,

		`Project artwork: ${artwork.length}`,
		`Usage filter: ${input.filter}`,
		`Matched artwork: ${matches.length}`,
		`Page: ${input.page}`,
		`Total pages: ${totalPages}`,
		`Limit: ${input.limit}`,
		`Returned artwork: ${pageArtwork.length}`,
		`Has previous page: ${previous !== undefined}`,
		`Has next page: ${next !== undefined}`,
		...pageLines,
		"",
		"Artwork:",
		renderedArtwork || "- none",
		...(hasPreview
			? [
					`Preview: ${formatMcpToolCallFn(preview)}`,
				]
			: []),
		`Token: ${project.token}`,
	].join("\n");
	return readAuthoringTextResultFn(text, project.token, {
		...navigation,
		matches: pageArtwork.map(({ uid, title, type }) => ({
			uid,
			title,
			type,
		})),
		...(hasPreview
			? {
					preview,
				}
			: {}),
	});
};
