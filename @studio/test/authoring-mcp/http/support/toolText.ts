import { isMatching, P } from "ts-pattern";
import { expect } from "vitest";

export interface ToolResult {
	readonly content?: unknown;
	readonly isError?: unknown;
	readonly structuredContent?: unknown;
}

/** The result contract: one text block, PNG image blocks only after it, never structuredContent. */
const readTextBlockFn = (result: ToolResult): string => {
	expect(result).not.toHaveProperty("structuredContent");
	if (
		!isMatching(
			[
				{
					type: "text",
					text: P.string,
				},
				...P.array({
					type: "image",
					mimeType: "image/png",
					data: P.string,
				}),
			],
			result.content,
		)
	)
		throw new Error(`Expected one MCP text block: ${JSON.stringify(result)}`);
	return result.content[0].text;
};

/** Text of a successful result: knowledge Markdown, or the JSON document of every other tool. */
export const toolTextFn = (result: ToolResult): string => {
	expect(result.isError, JSON.stringify(result.content)).not.toBe(true);
	return readTextBlockFn(result);
};

export const toolJsonFn = <T>(result: ToolResult): T => JSON.parse(toolTextFn(result));

/** JSON of a Board result, which reports a failed batch as its own receipt rather than `{error}`. */
export const toolDocumentFn = (result: ToolResult): unknown => JSON.parse(readTextBlockFn(result));

/** The `error` member of a failed result's JSON text. */
export const toolErrorFn = (result: ToolResult) => {
	expect(result.isError).toBe(true);
	const document: unknown = JSON.parse(readTextBlockFn(result));
	if (
		!isMatching(
			{
				error: {
					code: P.string,
					message: P.string,
				},
			},
			document,
		)
	)
		throw new Error(`Expected an MCP error document: ${JSON.stringify(document)}`);
	return document.error;
};
