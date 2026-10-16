import type { Effect } from "effect";
import type { StripeError } from "../error/StripeError";
import type { ProductSchema } from "../schema/ProductSchema";
import type { LicenseSchema } from "../schema/LicenseSchema";

/** Reuses successful catalogue reads for 15 minutes per factory; ownership always reads live Stripe truth. */
export interface StripeCatalog {
	readonly readCatalogFx: () => Effect.Effect<readonly ProductSchema.Type[], StripeError>;
	readonly readLicensesFx: (
		customer: string,
	) => Effect.Effect<readonly LicenseSchema.Type[], StripeError>;
}
