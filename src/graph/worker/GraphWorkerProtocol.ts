import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";
import type { GraphResult } from "~/graph/type/GraphResult";

export type GraphWorkerRequest =
	| {
			readonly kind: "publish";
			readonly requestId: number;
			readonly project: ProjectPayloadSchema.Type;
	  }
	| {
			readonly kind: "query";
			readonly requestId: number;
			readonly publicationId: number;
			readonly query: GraphQuerySchema.Type;
	  }
	| {
			readonly kind: "cancel";
			readonly requestId: number;
	  };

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
