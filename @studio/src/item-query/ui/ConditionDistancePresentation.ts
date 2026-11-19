import type { z } from "zod";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";
import { Globe2 } from "lucide-react";

export const ConditionDistancePresentation = {
	...BoardDistancePresentation,
	spaces: {
		description: "Every Space and Inventory, including stored materials.",
		icon: Globe2,
		label: "Spaces",
		phrase: "across all searchable Spaces and Inventories",
	},
} as const satisfies Record<
	z.infer<typeof ConditionQuerySchema>["distance"],
	BoardDistancePresentation.Entry
>;
