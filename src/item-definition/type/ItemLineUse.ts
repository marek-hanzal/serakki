import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
/** Production owns every recipe; this projection adds only its execution identity and Default. */
export type ItemLineUse<Outcome = LineSchema.Type["outcome"]> = Omit<
	ProductionLineSchema.Type,
	"uid" | "outcome"
> & {
	readonly outcome?: Outcome;
	readonly uid: IdSchema.Type;
	readonly lineUid: IdSchema.Type;
	readonly sourceUid: IdSchema.Type;
	readonly type: "production";
	readonly trigger: "manual";
	readonly default: boolean;
};
