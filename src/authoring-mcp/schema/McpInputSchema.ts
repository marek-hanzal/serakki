import { z } from "zod";
import { InputSchema } from "~/production-input/schema/InputSchema";

export const McpInputSchema = InputSchema.meta({
	id: "McpInputSchema",
	description:
		"Consume eligible Board Items or pay an exact Counter cost atomically when the Line executes.",
});

export type McpInputSchema = typeof McpInputSchema;
export namespace McpInputSchema {
	export type Type = z.output<McpInputSchema>;
}
