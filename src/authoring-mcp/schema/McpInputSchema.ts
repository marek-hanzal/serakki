import { z } from "zod";
import { InputSchema } from "~/production-input/schema/InputSchema";

export const McpInputSchema = InputSchema.meta({
	id: "McpInputSchema",
	description:
		"Consume the complete eligible Board material cohort atomically when Production starts.",
});

export type McpInputSchema = typeof McpInputSchema;
export namespace McpInputSchema {
	export type Type = z.output<McpInputSchema>;
}
