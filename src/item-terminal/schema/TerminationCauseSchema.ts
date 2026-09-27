import { z } from "zod";

/** The currently admitted reasons for a terminal line. Other removal sources can extend this. */
export const TerminationCauseSchema = z.enum([
	"expired",
	"depleted",
]);
export type TerminationCauseSchema = typeof TerminationCauseSchema;
export namespace TerminationCauseSchema {
	export type Type = z.infer<TerminationCauseSchema>;
}
