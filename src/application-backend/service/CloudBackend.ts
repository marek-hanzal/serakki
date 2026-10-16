import { Context, type Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import type { RegistrationAcceptance } from "~/registration/service/RegistrationAcceptance";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import type { PackCatalogError } from "~/pack-catalog/error/PackCatalogError";
import type { ApplicationBackend } from "./ApplicationBackend";
import type { StripeCatalog } from "~/stripe/service/StripeCatalog";

export interface CloudBackend {
	readonly database: Kysely<Database>;
	readonly auth: HostedAuth;
	readonly acceptance: RegistrationAcceptance;
	readonly origin: string;
	readonly databaseConfigured: boolean;
	readonly stripe: StripeCatalog;
	readonly backend: Pick<ApplicationBackend, "games" | "diagnostics" | "writeIncidentFx">;
	readonly readCatalogFx: (
		url: string,
	) => Effect.Effect<PackCatalogSchema.Type, PackCatalogError>;
}
export const CloudBackend = Context.Service<CloudBackend>("CloudBackend");
