import type { GraphOperation } from "~/graph/type/GraphOperation";

/** One directed authored operation step, without gameplay feasibility evaluation. */
export interface GraphFlowStep {
	readonly from: string;
	readonly to: string;
	readonly operationId: string;
	readonly kind: GraphOperation["kind"];
	readonly owner: string;
	readonly evidence: {
		readonly fromRole: "owner" | "input" | "target";
		readonly output: "replacement" | "stack" | "outcome";
		readonly participants: readonly string[];
		/** Authored owner timing only; the operation reference is snapshot-bound. */
		readonly scheduling?:
			| {
					readonly kind: "interval";
					readonly operationId: string;
					readonly intervalSeconds: number;
			  }
			| {
					readonly kind: "lifetime";
					readonly operationId: string;
					readonly durationSeconds: number;
					readonly enable: boolean;
			  }
			| {
					readonly kind: "depletion";
					readonly operationId: string;
					readonly initialUnits: number;
			  };
		/** Explicit authored facts, including scoped rules and stochastic selection; never evaluated. */
		readonly facts: readonly string[];
	};
}
