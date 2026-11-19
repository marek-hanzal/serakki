import type { GraphResult } from "~studio/graph/type/GraphResult";
import type { GraphFlow } from "~studio/graph/type/GraphFlow";

export interface GraphFlowResult {
	readonly flows: readonly GraphFlow[];
	readonly status: GraphResult["status"];
	readonly truncated: boolean;
	readonly reasons: GraphResult["reasons"];
	readonly expansions: number;
}
