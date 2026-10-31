import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { ProductionSchema } from "~/production/schema/ProductionSchema";

/** Ephemeral consumer context, never another authored definition or persisted execution. */
export type LineExecutionDefinition = Omit<LineSchema.Type, "uid"> & {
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
				readonly trigger: "manual";
				readonly show: IdSchema.Type;
				readonly hide: IdSchema.Type;
				readonly terminationCause?: never;
		  }
		| {
				readonly type: "interval";
				readonly trigger: "clock-interval";
				readonly show?: never;
				readonly hide?: never;
				readonly terminationCause?: never;
		  }
		| {
				readonly type: "lifetime";
				readonly trigger: "item-termination";
				readonly terminationCause: "expired";
				readonly show?: never;
				readonly hide?: never;
		  }
		| {
				readonly type: "units";
				readonly trigger: "item-termination";
				readonly terminationCause: "depleted";
				readonly show?: never;
				readonly hide?: never;
		  }
	);
