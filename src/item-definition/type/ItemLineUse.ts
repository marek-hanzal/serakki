import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { ProductionSchema } from "~/production/schema/ProductionSchema";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";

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
	readonly influences?: ProductionSchema.Type["influences"];
} & (
		| {
				readonly type: "production";
				readonly runtimeMs: ProductionSchema.Type["runtimeMs"];
				readonly default: boolean;
				readonly ui: ProductionSchema.Type["ui"];
				readonly weight?: never;
				readonly trigger: "manual";
				readonly artwork?: ProductionSchema.Type["artwork"];
				readonly visible?: IdSchema.Type;
				readonly terminationCause?: never;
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
				readonly terminationCause?: never;
		  }
		| {
				readonly type: "lifetime";
				readonly runtimeMs: 0;
				readonly default: false;
				readonly ui: "simple";
				readonly weight: WeightedLinesSchema.Candidate["weight"];
				readonly trigger: "item-termination";
				readonly terminationCause: "expired";
				readonly artwork?: never;
				readonly visible?: never;
		  }
		| {
				readonly type: "interaction";
				readonly trigger: "interaction";
				readonly interactionOn: "apply" | "receive";
				readonly interactionBranch: "dragged" | "target";
				readonly runtimeMs?: never;
				readonly default?: never;
				readonly ui?: never;
				readonly weight: WeightedLinesSchema.Candidate["weight"];
				readonly artwork?: never;
				readonly visible?: never;
				readonly terminationCause?: never;
		  }
		| {
				readonly type: "reaction";
				readonly trigger: "condition";
				readonly conditionUid: IdSchema.Type;
				readonly reactionTitle: ReactionSchema.Type["title"];
				readonly runtimeMs?: never;
				readonly default?: never;
				readonly ui?: never;
				readonly weight: WeightedLinesSchema.Candidate["weight"];
				readonly artwork?: never;
				readonly visible?: never;
				readonly terminationCause?: never;
		  }
	);
