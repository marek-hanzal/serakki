import { IdSchema } from "~/game-value/schema/IdSchema";

/** The optional gate every Outcome shares, whatever its kind. */
export const OutcomeAvailableSchema = IdSchema.optional().describe(
	"Optional Condition required to run this outcome; omission keeps it always available.",
);
