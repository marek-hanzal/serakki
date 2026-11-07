import { match } from "ts-pattern";
import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";
import type { ItemConnectionFilterSchema } from "~/graph/schema/ItemConnectionFilterSchema";

/** UI presets select typed roles; rule mentions never become consumed inputs. */
export const readItemConnectionQueryFn = (
	itemUid: string,
	filter: ItemConnectionFilterSchema.Type,
	to?: string,
): GraphQuerySchema.Type => ({
	kind: "connections",
	from: `item:${itemUid}`,
	to,
	direction: match(filter)
		.returnType<GraphQuerySchema.Type["direction"]>()
		.with("all", () => "both")
		.with("receives-from", "inputs", "produced-by", "referenced-by", () => "in")
		.with("applies-to", "required-by", "produces", "references", () => "out")
		.exhaustive(),
	kinds: match(filter)
		.returnType<GraphQuerySchema.Type["kinds"]>()
		.with("all", () => undefined)
		.with("applies-to", "receives-from", () => [
			"interaction-selector",
		])
		.with("references", "referenced-by", () => [
			"item-material",
			"artwork-condition",
			"rule-reference",
			"order-outcome",
			"drop-target",
			"move-target",
			"rule-counter",
			"item-counter",
			"counter-influence",
			"line-condition",
			"interaction-condition",
			"reaction-condition",
			"line-influence",
			"outcome-set-condition",
			"outcome-condition",
			"lock-unlock-condition",
		])
		.with("inputs", "required-by", () => [
			"line-material",
			"counter-input",
		])
		.with("produces", "produced-by", () => [
			"line-item-outcome",
			"interval-item-outcome",
			"interaction-item-outcome",
			"lifetime-item-outcome",
			"reaction-item-outcome",
			"replace-outcome",
			"space-outcome",
			"space-reset-outcome",
			"space-reset-target",
			"item-space",
			"playlist-outcome",
			"atmosphere-outcome",
		])
		.exhaustive(),
	maxDepth: 1,
	detail: "full",
	limit: 100,
	maxExpansions: 10000,
	timeoutMs: 1000,
});
