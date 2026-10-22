import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** A private account document, independent of current game access. */
export const PurchaseContractSummarySchema = z.strictObject({
	id: IdSchema,
	license: IdSchema,
	name: z.string().min(1),
	at: z.iso.datetime(),
});
export type PurchaseContractSummarySchema = typeof PurchaseContractSummarySchema;
export namespace PurchaseContractSummarySchema {
	export type Type = z.infer<PurchaseContractSummarySchema>;
}
