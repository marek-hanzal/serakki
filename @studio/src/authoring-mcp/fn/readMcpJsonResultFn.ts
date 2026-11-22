import type { CallToolResult } from "@modelcontextprotocol/server";

/**
 * Every tool result except prose knowledge: one compact JSON text block, then any PNG payloads.
 * Clients that receive structuredContent show the model only that and drop the text, so no
 * result carries structuredContent; the JSON text is the whole contract.
 */
export const readMcpJsonResultFn = (
	value: object,
	pngs: readonly string[] = [],
): CallToolResult => ({
	content: [
		{
			type: "text",
			text: JSON.stringify(value),
		},
		...pngs.map((data) => ({
			type: "image" as const,
			data,
			mimeType: "image/png",
		})),
	],
});
