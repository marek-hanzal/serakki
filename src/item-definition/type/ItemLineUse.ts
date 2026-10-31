import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { ProductionSchema } from "~/production/schema/ProductionSchema";
import type { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";

/** Ephemeral consumer context, never another authored definition or persisted execution. */
export type ItemLineUse = Omit<LineSchema.Type, "uid"> & {
	readonly uid: IdSchema.Type;
	readonly lineUid: IdSchema.Type;
	readonly sourceUid: IdSchema.Type;
	readonly runtimeMs: ProductionSchema.Type["runtimeMs"];
	readonly default: boolean;
	readonly ui: ProductionSchema.Type["ui"];
	readonly influences?: ProductionSchema.Type["influences"];
} & (
		| {
				readonly type: "production";
				readonly weight?: never;
				readonly trigger: "manual";
				readonly show: IdSchema.Type;
				readonly hide: IdSchema.Type;
				readonly terminationCause?: never;
		  }
		| {
				readonly type: "interval";
				readonly weight: LineReferenceSchema.Type["weight"];
				readonly trigger: "clock-interval";
				readonly show?: never;
				readonly hide?: never;
				readonly terminationCause?: never;
		  }
		| {
				readonly type: "lifetime";
				readonly weight: LineReferenceSchema.Type["weight"];
				readonly trigger: "item-termination";
				readonly terminationCause: "expired";
				readonly show?: never;
				readonly hide?: never;
		  }
		| {
				readonly type: "units";
				readonly weight: LineReferenceSchema.Type["weight"];
				readonly trigger: "item-termination";
				readonly terminationCause: "depleted";
				readonly show?: never;
				readonly hide?: never;
		  }
	);
