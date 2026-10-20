/** Counts cover the filtered scope; incomplete counts are lower bounds, never totals. */
export type GraphOperationAggregation = {
	readonly count: number;
	readonly complete: boolean;
} & (
	| {
			readonly mode: "count";
	  }
	| {
			readonly mode: "group";
			readonly by: "kind" | "owner" | "action" | "effect" | "ownership" | "lineTitle";
			readonly groups: readonly {
				readonly key: string | null;
				readonly label: string;
				readonly count: number;
			}[];
	  }
);
