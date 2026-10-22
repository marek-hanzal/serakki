import { z } from "zod";
import { PurchaseContractNoticeSchema } from "./PurchaseContractNoticeSchema";

export const PurchaseContractAcknowledgmentSchema = PurchaseContractNoticeSchema.pick({
	id: true,
	sha256: true,
});
export type PurchaseContractAcknowledgmentSchema = typeof PurchaseContractAcknowledgmentSchema;
export namespace PurchaseContractAcknowledgmentSchema {
	export type Type = z.infer<PurchaseContractAcknowledgmentSchema>;
}
