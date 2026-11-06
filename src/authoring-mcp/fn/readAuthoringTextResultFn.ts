import type { CallToolResult } from "@modelcontextprotocol/server";

/** Publish the accepted authoring token alongside a single text or JSON document. */
export const readAuthoringTextResultFn = (
	text: string,
	token: string,
	details: Record<string, unknown> = {},
): CallToolResult => ({
	content: [
		{
			type: "text",
			text,
		},
	],
	structuredContent: {
		...details,
		token,
	},
});
