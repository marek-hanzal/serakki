import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";

/** Pool identity includes its Interval or Reaction UID, never the chosen Line. */
export const readLineSelectionPoolUidFn = ({
	type,
	uid,
}: LineSelectionPool.Source): IdSchema.Type =>
	JSON.stringify([
		type,
		uid,
	]);
