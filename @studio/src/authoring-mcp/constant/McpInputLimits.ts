/**
 * MCP request admission only; project files and media bodies have their own limits.
 * `toolElements` bounds SDK arguments before schema validation. `serialized*` bound the
 * decoded `input` JSON before canonical Zod validation (the root container is depth 1);
 * the larger budget admits complete Item batches without letting a string bypass limits.
 */
export const McpInputLimits = {
	requestBodyBytes: 1024 * 1024,
	toolElements: 10000,
	serializedElements: 100000,
	serializedDepth: 64,
} as const;
