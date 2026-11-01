import { z } from "zod";
import { InputSchema } from "~/production-input/schema/InputSchema";

export const McpInputSchema = InputSchema.meta({
	id: "McpInputSchema",
	description:
		"Consume or reserve delivered Items, or pay a Counter cost when Production starts.",
});

export type McpInputSchema = typeof McpInputSchema;
export namespace McpInputSchema {
	export type Type = z.output<McpInputSchema>;
}
