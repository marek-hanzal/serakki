import type { CallToolResult } from "@modelcontextprotocol/server";

type ToolCall = {
	readonly name: string;
	readonly arguments: Record<string, unknown>;
};

/** Keep pages without callable navigation or detail links as plain text. */
export const readCollectionPageResultFn = (
	text: string,
	navigation: {
		readonly previous?: ToolCall;
		readonly continue?: ToolCall;
	},
	reads: readonly ToolCall[],
): string | CallToolResult => {
	if (
		reads.length === 0 &&
		navigation.previous === undefined &&
		navigation.continue === undefined
	)
		return text;
	return {
		content: [
			{
				type: "text",
				text,
			},
		],
		structuredContent: {
			...navigation,
			...(reads.length === 0
				? {}
				: {
						reads,
					}),
		},
	};
};
