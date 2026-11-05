import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";

/** Explicit scalar whitelist; authored documents belong to hydration readers. */
export interface GraphDiscoveryEdge {
	readonly id: string;
	readonly from: string;
	readonly to: string;
	readonly kind: GraphEdge["kind"];
	readonly operationId?: string;
	readonly metadata: Pick<
		GraphEdge["annotations"],
		| "alternative"
		| "chance"
		| "outcomeForm"
		| "inputIndex"
		| "role"
		| "boardLocal"
		| "not"
		| "timeFact"
		| "conditionField"
		| "outcomeConditionField"
		| "influenceIndex"
	> & {
		readonly selectorType?: "item" | "group" | "any";
		readonly group?: string;
		readonly inputType?: "materials" | "counter";
		readonly mode?: "consume" | "reserve";
		readonly distance?: ConditionQuerySchema.Type["distance"];
		readonly quantity?: number;
		readonly quantityMin?: number;
		readonly quantityMax?: number;
		readonly counterMin?: number;
		readonly counterMax?: number;
		readonly counterMinInclusive?: boolean;
		readonly counterMaxInclusive?: boolean;
		readonly counterOperation?: "add" | "subtract";
		readonly counterAmount?: number;
		readonly counterCost?: number;
		readonly productionUid?: string;
		readonly orderTarget?: "self" | "query";
		readonly dropTarget?: "query" | "space";
		readonly targetSpaceUid?: string;
		readonly dx?: number;
		readonly dy?: number;
		readonly x?: number;
		readonly y?: number;
	};
}
