import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { SpaceExecutionIdentity } from "~/space/type/SpaceExecutionIdentity";

/** Each exact Item or Space generation owns its weighted choices. */
export interface LineSelectionPool {
	readonly owner: LineSelectionPool.Owner;
	readonly source: LineSelectionPool.Source;
}
export namespace LineSelectionPool {
	export type Owner =
		| {
				readonly type: "item";
				readonly itemId: IdSchema.Type;
				readonly itemUid: IdSchema.Type;
		  }
		| {
				readonly type: "space";
				readonly execution: SpaceExecutionIdentity;
				readonly spaceUid: IdSchema.Type;
		  };
	export interface Source {
		readonly type: "interval" | "reaction";
		readonly uid: IdSchema.Type;
	}
}
