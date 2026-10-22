import type { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { StripeError } from "~/stripe/error/StripeError";
import type { PurchaseContractDraftSchema } from "../schema/PurchaseContractDraftSchema";
import type { PurchaseContractOrderSchema } from "../schema/PurchaseContractOrderSchema";
import type { PurchaseContractSummarySchema } from "../schema/PurchaseContractSummarySchema";
import type { PurchaseContractNoticeSchema } from "../schema/PurchaseContractNoticeSchema";
import type { PurchaseContractAcknowledgmentSchema } from "../schema/PurchaseContractAcknowledgmentSchema";
import type { PurchaseContractNoticeError } from "../error/PurchaseContractNoticeError";

/** Server writes private immutable documents; users can list and download only their own copies. */
export interface PurchaseContracts {
	readonly prepareFx: (
		draft: PurchaseContractDraftSchema.Type,
	) => Effect.Effect<void, StripeError>;
	readonly confirmFx: (
		user: string,
		order: PurchaseContractOrderSchema.Type,
		database?: Kysely<Database>,
	) => Effect.Effect<void, StripeError>;
	readonly listFx: (
		user: string,
	) => Effect.Effect<readonly PurchaseContractSummarySchema.Type[], StripeError>;
	readonly downloadFx: (user: string, id: string) => Effect.Effect<string, StripeError>;
	readonly pendingFx: (
		user: string,
	) => Effect.Effect<readonly PurchaseContractNoticeSchema.Type[], PurchaseContractNoticeError>;
	readonly acknowledgeFx: (
		user: string,
		input: PurchaseContractAcknowledgmentSchema.Type,
	) => Effect.Effect<void, PurchaseContractNoticeError>;
	readonly requireNoticeFx: (user: string) => Effect.Effect<void, PurchaseContractNoticeError>;
}
