import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";

/** Player removal keeps semantic Board identity; exact tool removal retains revision admission. */
export type RemoveItemCommand =
	| {
			readonly kind: "semantic";
			readonly item: BoardItemReference;
	  }
	| {
			readonly kind: "exact";
			readonly item: {
				readonly itemId: IdSchema.Type;
				readonly revision: RevisionSchema.Type;
			};
	  };
