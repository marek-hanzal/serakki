import type { Effect } from "effect";
import type { StripeError } from "../error/StripeError";
import type { LicenseSchema } from "../schema/LicenseSchema";

/** Purchase evidence and historical Products remain live Stripe truth. */
export interface StripeCatalog {
	readonly readLicensesFx: (
		customer: string,
	) => Effect.Effect<readonly LicenseSchema.Type[], StripeError>;
}
