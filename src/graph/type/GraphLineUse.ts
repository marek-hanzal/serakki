import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Authored use metadata with scalar base duration and separate Influence references. */
export type GraphLineUse =
	| GraphLineUse.Production
	| (Exclude<
			ItemLineUse,
			{
				type: "production";
			}
	  > & {
			readonly influences?: never;
	  })
	| GraphLineUse.Space;

export namespace GraphLineUse {
	type ProductionUse = Extract<
		ItemLineUse,
		{
			type: "production";
		}
	>;
	export type Production = Omit<ProductionUse, "runtimeMs"> & {
		readonly runtimeMs: ProductionUse["runtimeMs"]["base"];
		readonly influences?: ProductionUse["runtimeMs"]["influences"];
	};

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
