import { z } from "zod";

/**
 * Each kind keeps one authored role; consumers may select several without merging occurrences.
 * Direction and meaning per kind are owned by the exhaustive `edgeKinds` record in
 * `readGraphSchemaTextFn` (published as `graph_schema_json`), so a new kind fails TypeScript
 * until it is described there.
 */
export const GraphEdgeKindSchema = z.enum([
	"item-material",
	"artwork-condition",
	"line-material",
	"line-item-outcome",
	"interval-item-outcome",
	"interaction-item-outcome",
	"line-condition",
	"outcome-set-condition",
	"outcome-condition",
	"move-outcome",
	"move-target",
	"replace-outcome",
	"self-drop-outcome",
	"remove-outcome",
	"interaction-selector",
	"rule-reference",
	"rule-space",
	"rule-atmosphere-phase",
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
	"item-counter",
	"rule-counter",
	"counter-outcome",
	"order-outcome",
]);
export type GraphEdgeKindSchema = typeof GraphEdgeKindSchema;
export namespace GraphEdgeKindSchema {
	export type Type = z.infer<GraphEdgeKindSchema>;
}
