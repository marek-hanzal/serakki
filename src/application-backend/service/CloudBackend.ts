import { Context, type Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import type { ApplicationBackend } from "./ApplicationBackend";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import type { StripeCustomer } from "~/stripe/service/StripeCustomer";
import type { StripeCheckout } from "~/stripe/service/StripeCheckout";
import type { WelcomeMail } from "~/authentication-mail/service/WelcomeMail";
import type { PurchaseContracts } from "~/purchase-contract/service/PurchaseContracts";
import type { createRegistrationCapacityFx } from "~/registration/fx/createRegistrationCapacityFx";

export interface CloudBackend {
	readonly database: Kysely<Database>;
	readonly auth: HostedAuth;
	readonly registration: createRegistrationCapacityFx.Output;
	readonly origin: string;
	readonly databaseConfigured: boolean;
	readonly readEntitlementsFx: (
		user: string,
	) => Effect.Effect<readonly EntitlementSchema.Type[], unknown>;
	readonly syncEntitlementsFx: (user: string) => Effect.Effect<void, unknown>;
	readonly customer: StripeCustomer;
	readonly welcome: WelcomeMail;
	readonly checkout: StripeCheckout;
	readonly contracts: PurchaseContracts;
	readonly stripeWebhookFx: (request: Request) => Effect.Effect<Response>;
	readonly refreshPackCatalogFx: Effect.Effect<readonly string[], unknown>;
	readonly createUserBackendFx: (
		userId: IdSchema.Type,
	) => Effect.Effect<
		Pick<ApplicationBackend, "games" | "diagnostics" | "writeIncidentFx">,
		unknown
	>;
}
export const CloudBackend = Context.Service<CloudBackend>("CloudBackend");
