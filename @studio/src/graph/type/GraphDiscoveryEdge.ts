import type { z } from "zod";
import type { GraphEdge } from "~studio/graph/type/GraphEdge";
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
		| "phaseUid"
		| "conditionField"
		| "counterPresence"
		| "outcomeConditionField"
	> & {
		readonly selectorType?: "item" | "group" | "any";
		readonly groupUid?: number;
		readonly inputType?: "materials";
		readonly distance?: z.infer<typeof ConditionQuerySchema>["distance"];
		readonly quantity?: number;
		readonly quantityMin?: number;
		readonly quantityMax?: number;
		readonly counterMin?: number;
		readonly counterMax?: number;
		readonly counterMinInclusive?: boolean;
		readonly counterMaxInclusive?: boolean;
		readonly counterDelta?: number;
		readonly counterTransfer?: boolean;
		readonly productionUid?: number;
		readonly orderTarget?: "self" | "query";
		readonly dropTarget?: "position";
		readonly targetSpaceUid?: number;
		readonly dx?: number;
		readonly dy?: number;
		readonly x?: number;
		readonly y?: number;
	};
}
