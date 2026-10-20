/** Counts are complete; identities are bounded samples for exact follow-up queries. */
export type GraphAuditFact =
	| {
			readonly kind: "producer" | "usage" | "behavior" | "configuration-only" | "reference";
			readonly count: number;
			readonly operationIds: readonly string[];
	  }
	| {
			readonly kind: "template";
			readonly count: number;
			readonly nodeIds: readonly string[];
	  };
