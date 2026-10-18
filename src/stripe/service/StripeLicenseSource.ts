import type { Effect } from "effect";
import type { StripeError } from "../error/StripeError";
import type { LicenseOutcomeSchema } from "../schema/LicenseOutcomeSchema";

/** Complete current Customer/Product outcomes, independent of the public catalogue. */
export interface StripeLicenseSource {
	readonly readOutcomesFx: (
		customer: string,
	) => Effect.Effect<readonly LicenseOutcomeSchema.Type[], StripeError>;
}
