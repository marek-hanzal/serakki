import type { CallToolResult } from "@modelcontextprotocol/server";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

import { createArtworkSearchFn } from "~/artwork-authoring/fn/createArtworkSearchFn";
import { ArtworkAtlasMaxCells } from "~/authoring-mcp/constant/ArtworkAtlasMaxCells";
import type { ArtworkAtlasInputSchema } from "~/authoring-mcp/schema/ArtworkAtlasInputSchema";
import type { ArtworkCollectionInputSchema } from "~/authoring-mcp/schema/ArtworkCollectionInputSchema";

const escapeJsonLineSeparatorsFn = (json: string) =>
	json
		.replaceAll("\u0085", "\\u0085")
		.replaceAll("\u2028", "\\u2028")
		.replaceAll("\u2029", "\\u2029");

const readSingleLineValueFn = (value: string) =>
	/[\r\n\v\f\u001c-\u001e\u0085\u2028\u2029]/u.test(value) || value.startsWith('"')
		? escapeJsonLineSeparatorsFn(JSON.stringify(value))
		: value;

/** Filters, pages, and formats one artwork_collection response. */
export const readArtworkCollectionResultFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	input: ArtworkCollectionInputSchema.Type,
): CallToolResult => {
	const artwork = project.resources.filter(({ type }) => type === "artwork");
	const matches = createArtworkSearchFn({
		config: project.config,
		filter: input.filter,
		resources: artwork,
	})(input.query ?? "");
	const totalPages = Math.ceil(matches.length / input.limit);
	const pageArtwork = matches.slice((input.page - 1) * input.limit, input.page * input.limit);
	const hasPreviousPage = input.page > 1;
	const hasNextPage = input.page * input.limit < matches.length;
	const renderedArtwork = pageArtwork
		.map(
			({ uid, title }) =>
				`- Type: artwork\n  UID: ${readSingleLineValueFn(uid)}\n  Title: ${readSingleLineValueFn(title)}`,
		)
		.join("\n\n");
	const preview = {
		name: "artwork_atlas",
		arguments: {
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
		`Has previous page: ${hasPreviousPage}`,
		`Has next page: ${hasNextPage}`,
		...(hasPreviousPage
			? [
					`Previous page: ${input.page - 1}`,
				]
			: []),
		...(hasNextPage
			? [
					`Next page: ${input.page + 1}`,
				]
			: []),
		"",
		"Artwork:",
		renderedArtwork || "- none",
		...(hasPreview
			? [
					`Preview: ${preview.name}(${escapeJsonLineSeparatorsFn(JSON.stringify(preview.arguments))})`,
				]
			: []),
		`Token: ${project.token}`,
	].join("\n");
	return {
		content: [
			{
				type: "text",
				text,
			},
		],
		...(hasPreview
			? {
					structuredContent: {
						preview,
					},
				}
			: {}),
	};
};
