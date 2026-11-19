import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { GraphQuerySchema } from "~studio/graph/schema/GraphQuerySchema";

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
