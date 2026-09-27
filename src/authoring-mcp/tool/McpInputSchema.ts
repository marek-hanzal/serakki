import { z } from "zod";
import { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import { UnitsSchema } from "~/production-input/schema/UnitsSchema";

// The Editor authors whole-item delivery and unit payment as separate inputs.
const McpMaterialSchema = MaterialSchema.omit({
	units: true,
})
	.strict()
	.meta({
		id: "McpMaterialSchema",
		description:
			"Consume or reserve whole Items. Add a separate Units input to spend Units from the owner or a queried Board target.",
	});

export const McpInputSchema = z
	.discriminatedUnion("type", [
		McpMaterialSchema,
		UnitsSchema,
	])
	.meta({
		id: "McpInputSchema",
		description: "An Editor-authorable material delivery or separate unit payment input.",
	});

export type McpInputSchema = typeof McpInputSchema;
export namespace McpInputSchema {
	export type Type = z.output<McpInputSchema>;
}
