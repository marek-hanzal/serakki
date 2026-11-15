import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

/** Worker-local watch state. Only its semantic Detail projection crosses the process boundary. */
export type GameDetailSubject =
	| {
			readonly kind: "instance";
			readonly itemId: RuntimeIdSchema.Type;
	  }
	| {
			readonly kind: "removed";
			readonly snapshot: RuntimeItemSchema.Type;
			readonly removedAtSequence: number;
	  };
