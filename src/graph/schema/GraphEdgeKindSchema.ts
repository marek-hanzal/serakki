import { z } from "zod";

/** Each kind keeps one authored role; consumers may select several without merging occurrences. */
export const GraphEdgeKindSchema = z.enum([
	"item-material",
	"artwork-condition",
	"line-material",
	"counter-input",
	"line-item-outcome",
	"line-condition",
	"interaction-condition",
	"reaction-condition",
	"line-influence",
	"outcome-set-condition",
	"outcome-condition",
	"lock-unlock-condition",
	"move-outcome",
	"move-target",
	"replace-outcome",
	"self-drop-outcome",
	"remove-outcome",
	"interaction-selector",
	"rule-reference",
	"rule-space",
	"rule-atmosphere-point",
	"space-outcome",
	"space-reset-outcome",
	"space-reset-target",
	"item-space",
	"playlist-outcome",
	"atmosphere-outcome",
	"inventory-space",
	"space-item",
	"space-atmosphere",
	"background-material",
	"start-space",
	"condition-ruleset",
	"influence-condition",
	"item-counter",
	"counter-influence",
	"rule-counter",
	"counter-outcome",
	"order-outcome",
	"drop-target",
]);
export type GraphEdgeKindSchema = typeof GraphEdgeKindSchema;
export namespace GraphEdgeKindSchema {
	export type Type = z.infer<GraphEdgeKindSchema>;
}
