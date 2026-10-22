import { createHash } from "node:crypto";
import terms from "../../../TERMS.md?raw";
import license from "../../../EULA.md?raw";
import playtest from "../../../PLAYTEST.md?raw";

/** Build inputs are copied once into the private Checkout draft, never reread at settlement. */
export const PurchaseContractDocuments = {
	terms,
	license,
	playtest,
	hash: createHash("sha256")
		.update(
			JSON.stringify([
				terms,
				license,
				playtest,
			]),
		)
		.digest("hex"),
} as const;
