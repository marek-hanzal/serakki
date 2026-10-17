import { Context, type Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import type { RegistrationAcceptance } from "~/registration/service/RegistrationAcceptance";
import type { ApplicationBackend } from "./ApplicationBackend";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { StripeCatalog } from "~/stripe/service/StripeCatalog";
import type { StripeCustomer } from "~/stripe/service/StripeCustomer";
import type { WelcomeMail } from "~/authentication-mail/service/WelcomeMail";

export interface CloudBackend {
	readonly database: Kysely<Database>;
	readonly auth: HostedAuth;
	readonly acceptance: RegistrationAcceptance;
	readonly origin: string;
	readonly databaseConfigured: boolean;
	readonly stripe: StripeCatalog;
	readonly customer: StripeCustomer;
	readonly welcome: WelcomeMail;
	readonly refreshPackCatalogFx: Effect.Effect<readonly string[], unknown>;
	readonly createUserBackendFx: (
		userId: IdSchema.Type,
	) => Effect.Effect<
		Pick<ApplicationBackend, "games" | "diagnostics" | "writeIncidentFx">,
		unknown
	>;
}
export const CloudBackend = Context.Service<CloudBackend>("CloudBackend");
