import type { GraphResult } from "~studio/graph/type/GraphResult";

export type StudioGraphQueryState =
	| {
			readonly status: "loading";
	  }
	| {
			readonly status: "error";
			readonly message: string;
	  }
	| {
			readonly status: "ready";
			readonly result: GraphResult;
	  };
