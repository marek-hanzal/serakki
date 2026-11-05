import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Authored use metadata; a Space has no Item UI, work duration, Default or termination. */
export type GraphLineUse = ItemLineUse | GraphLineUse.Space;

export namespace GraphLineUse {
	export type Space = {
		readonly ownerKind: "space";
		readonly uid: IdSchema.Type;
		readonly lineUid: IdSchema.Type;
		readonly sourceUid: IdSchema.Type;
		readonly weight: number;
		readonly available?: IdSchema.Type;
		readonly runtimeMs?: never;
		readonly default?: never;
		readonly ui?: never;
		readonly artwork?: never;
		readonly visible?: never;
		readonly influences?: never;
		readonly terminationCause?: never;
	} & (
		| {
				readonly type: "interval";
				readonly trigger: "clock-interval";
		  }
		| {
				readonly type: "lifetime";
				readonly trigger: "space-lifetime";
		  }
		| {
				readonly type: "reaction";
				readonly trigger: "condition";
				readonly conditionUid: IdSchema.Type;
				readonly reactionTitle: string;
		  }
	);
}
