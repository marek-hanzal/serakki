import type { CallToolResult } from "@modelcontextprotocol/server";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createArtworkSearchFn } from "~studio/artwork-authoring/fn/createArtworkSearchFn";
import { ArtworkAtlasMaxCells } from "~studio/authoring-mcp/constant/ArtworkAtlasMaxCells";
import { readCollectionPageFn } from "~studio/authoring-mcp/fn/readCollectionPageFn";
import { readMcpJsonResultFn } from "~studio/authoring-mcp/fn/readMcpJsonResultFn";
import type { ArtworkAtlasInputSchema } from "~studio/authoring-mcp/schema/ArtworkAtlasInputSchema";
import type { ArtworkCollectionInputSchema } from "~studio/authoring-mcp/schema/ArtworkCollectionInputSchema";

/** Filters and pages one artwork_collection response; a non-empty page carries its atlas preview call. */
export const readArtworkCollectionResultFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	input: ArtworkCollectionInputSchema.Type,
): CallToolResult => {
	const { entries, page } = readCollectionPageFn(
		"artwork_collection",
		input,
		createArtworkSearchFn({
			config: project.config,
			filter: input.filter,
			resources: project.resources.filter(({ type }) => type === "artwork"),
		})(input.query ?? ""),
	);
	return readMcpJsonResultFn({
		token: project.token,
		...page,
		artwork: entries.map(({ uid, title }) => ({
			uid,
			title,
		})),
		...(entries.length === 0
			? {}
			: {
					preview: {
						name: "artwork_atlas",
						arguments: {
							artworks: entries.slice(0, ArtworkAtlasMaxCells).map(({ uid }) => ({
								artworkId: uid,
							})),
						} satisfies ArtworkAtlasInputSchema.Type,
					},
				}),
	});
};
