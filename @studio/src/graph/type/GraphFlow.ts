import type { GraphFlowStep } from "~studio/graph/type/GraphFlowStep";

export interface GraphFlow {
	readonly nodes: readonly string[];
	readonly steps: readonly GraphFlowStep[];
}
