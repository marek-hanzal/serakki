import { z } from "zod";

/** The configured one-shot pool behind a Line use; its expiry does not imply Item removal. */
export const LineUseCauseSchema = z.enum([
	"expired",
]);
export type LineUseCauseSchema = typeof LineUseCauseSchema;
export namespace LineUseCauseSchema {
	export type Type = z.infer<LineUseCauseSchema>;
}
