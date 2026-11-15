import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import type { GameSourceProvenanceSchema } from "~/game-config-source/schema/GameSourceProvenanceSchema";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";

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
