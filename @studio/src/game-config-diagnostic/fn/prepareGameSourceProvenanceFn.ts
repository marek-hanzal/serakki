import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import type { GameSourceProvenanceSchema } from "~studio/game-config-diagnostic/schema/GameSourceProvenanceSchema";
import type { GameSourceProvenance } from "~studio/game-config-diagnostic/type/GameSourceProvenance";

/** Keeps missing source keys distinct from inherited JavaScript properties. */
export const prepareGameSourceProvenanceFn = ({
	items,
	...fields
}: GameSourceProvenanceSchema.Type): GameSourceProvenance => ({
	...fields,
	itemSourceById: new Map(
		Object.entries(items).map(([uid, source]) => [
			IdKeySchema.parse(uid),
			source,
		]),
	),
});
