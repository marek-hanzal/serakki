import { z } from "zod";

/** The configured one-shot pool behind a Line use; neither value implies Item removal. */
export const LineUseCauseSchema = z.enum([
	"expired",
	"depleted",
]);
export type LineUseCauseSchema = typeof LineUseCauseSchema;
export namespace LineUseCauseSchema {
	export type Type = z.infer<LineUseCauseSchema>;
}
