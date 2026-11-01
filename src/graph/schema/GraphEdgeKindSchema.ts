import { z } from "zod";

/** Each kind keeps one authored role; consumers may select several without merging occurrences. */
export const GraphEdgeKindSchema = z.enum([
	"line-material",
	"counter-input",
	"line-item-outcome",
	"line-condition",
	"reaction-condition",
	"line-influence",
	"outcome-set-condition",
	"outcome-condition",
	"move-outcome",
	"stack-outcome",
	"restore-outcome",
	"remove-outcome",
	"merge-stack",
	"merge-target-stack",
	"merge-restore",
	"merge-target",
	"merge-replacement",
	"merge-target-replacement",
	"merge-item-outcome",
	"merge-space",
	"rule-reference",
	"space-outcome",
	"space-reset-outcome",
	"space-reset-target",
	"item-space",
	"playlist-outcome",
	"inventory-space",
	"space-item",
	"space-atmosphere",
	"start-space",
	"condition-ruleset",
	"influence-condition",
	"item-counter",
	"counter-influence",
	"rule-counter",
	"counter-outcome",
]);
export type GraphEdgeKindSchema = typeof GraphEdgeKindSchema;
export namespace GraphEdgeKindSchema {
	export type Type = z.infer<GraphEdgeKindSchema>;
}
