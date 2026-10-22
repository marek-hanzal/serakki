import { z } from "zod";
import { PurchaseContractSummarySchema } from "./PurchaseContractSummarySchema";

/** Availability notification identifies the exact original private document. */
export const PurchaseContractNoticeSchema = PurchaseContractSummarySchema.extend({
	sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export type PurchaseContractNoticeSchema = typeof PurchaseContractNoticeSchema;
export namespace PurchaseContractNoticeSchema {
	export type Type = z.infer<PurchaseContractNoticeSchema>;
}
