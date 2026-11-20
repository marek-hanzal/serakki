import { expect } from "vitest";

export const toolTextFn = (result: { content?: unknown; isError?: unknown }): string => {
	expect(result.isError).not.toBe(true);
	if (!Array.isArray(result.content) || result.content.length !== 1)
		throw new Error("Expected one MCP content block.");
	const content: unknown = result.content[0];
	if (content === null || typeof content !== "object")
		throw new Error("Expected MCP text content.");
	const text = Reflect.get(content, "text");
	if (Reflect.get(content, "type") !== "text" || typeof text !== "string")
		throw new Error("Expected MCP text content.");
	return text;
};

export const toolJsonFn = <T>(result: { content?: unknown; isError?: unknown }): T => {
	return JSON.parse(toolTextFn(result));
};
