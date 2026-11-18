import type { GraphResult } from "~/graph/type/GraphResult";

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
