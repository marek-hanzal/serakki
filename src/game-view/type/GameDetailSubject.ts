import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

/** Worker-local watch state. Only its semantic Detail projection crosses the process boundary. */
export type GameDetailSubject =
	| {
			readonly kind: "definition";
			readonly itemUid: IdSchema.Type;
	  }
	| {
			readonly kind: "instance";
			readonly itemId: IdSchema.Type;
	  }
	| {
			readonly kind: "removed";
			readonly snapshot: RuntimeItemSchema.Type;
			readonly removedAtSequence: number;
	  };
