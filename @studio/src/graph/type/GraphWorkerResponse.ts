import type { GraphResult } from "~studio/graph/type/GraphResult";

export type GraphWorkerResponse =
	| {
			readonly requestId: number;
			readonly status: "published";
			readonly projectId: string;
			readonly revision: number;
	  }
	| {
			readonly requestId: number;
			readonly status: "success";
			readonly publicationId: number;
			readonly result: GraphResult;
	  }
	| {
			readonly requestId: number;
			readonly status: "error";
			readonly message: string;
	  };
