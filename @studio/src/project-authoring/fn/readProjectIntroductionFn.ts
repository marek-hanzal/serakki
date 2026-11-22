/** Studio's project form and MCP writers omit a blank introduction; the schema itself still accepts one. */
export const readProjectIntroductionFn = (introduction: string | undefined) =>
	introduction !== undefined && introduction.trim().length > 0 ? introduction : undefined;
