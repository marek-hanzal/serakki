import type { GameSourceProvenanceSchema } from "~studio/game-config-diagnostic/schema/GameSourceProvenanceSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Source identities prepared for exact diagnostic lookup; transport retains its record schema. */
export interface GameSourceProvenance extends Omit<GameSourceProvenanceSchema.Type, "items"> {
	readonly itemSourceById: ReadonlyMap<IdSchema.Type, string>;
}
