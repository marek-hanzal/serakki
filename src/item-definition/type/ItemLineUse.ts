import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";

/** Ephemeral consumer context, never another authored definition or persisted execution. */
export type ItemLineUse<Outcome = LineSchema.Type["outcome"]> = Omit<
	LineSchema.Type,
	"uid" | "outcome"
> & {
	readonly outcome?: Outcome;
	readonly uid: IdSchema.Type;
	readonly lineUid: IdSchema.Type;
	readonly sourceUid: IdSchema.Type;
	readonly available?: IdSchema.Type;
} & (
		| {
				readonly type: "production";
				readonly runtimeMs: ProductionLineSchema.Type["runtimeMs"];
				readonly default: boolean;
				readonly ui: ProductionLineSchema.Type["ui"];
				readonly weight?: never;
				readonly trigger: "manual";
				readonly artwork?: ProductionLineSchema.Type["artwork"];
				readonly visible?: IdSchema.Type;
		  }
		| {
				readonly type: "interval";
				readonly runtimeMs: 0;
				readonly default: false;
				readonly ui: "simple";
				readonly weight: WeightedLinesSchema.Candidate["weight"];
				readonly trigger: "clock-interval";
				readonly artwork?: never;
				readonly visible?: never;
		  }
	);
