import type { Effect } from "effect";
import type { StripeError } from "../error/StripeError";
import type { ProductSchema } from "../schema/ProductSchema";
import type { LicenseSchema } from "../schema/LicenseSchema";

/** Reads current Stripe truth without keeping a local catalogue or granting licenses. */
export interface StripeCatalog {
	readonly readCatalogFx: () => Effect.Effect<readonly ProductSchema.Type[], StripeError>;
	readonly readLicensesFx: (
		customer: string,
	) => Effect.Effect<readonly LicenseSchema.Type[], StripeError>;
}
