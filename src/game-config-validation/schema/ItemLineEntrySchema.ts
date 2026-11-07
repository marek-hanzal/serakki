import { z } from "zod";

import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";

export const ItemLineEntrySchema = z
	.object({
		line: ProductionLineSchema,
		path: DiagnosticPathSchema,
	})
	.strict()
	.meta({
		id: "ItemLineEntrySchema",
		description: "One product line together with its completed-config authoring path.",
	});

export type ItemLineEntrySchema = typeof ItemLineEntrySchema;

export namespace ItemLineEntrySchema {
	export type Type = z.infer<ItemLineEntrySchema>;
}
