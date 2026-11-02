import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { SpaceExecutionIdentity } from "~/space/type/SpaceExecutionIdentity";

/** The selection owner is independent of an interaction branch's current Self. */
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
	export type Source =
		| {
				readonly type: "interval" | "lifetime";
		  }
		| {
				readonly type: "reaction";
				readonly uid: IdSchema.Type;
		  }
		| {
				readonly type: "interaction";
				readonly uid: IdSchema.Type;
				readonly branch: "dragged" | "target";
		  };
}
