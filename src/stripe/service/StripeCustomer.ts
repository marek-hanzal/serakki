import type { Effect } from "effect";
import type { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import type { StripeError } from "../error/StripeError";

/** Customer creation uses one stable operation identity; SQL alone stores the account binding. */
export interface StripeCustomer {
	readonly createFx: (
		user: AuthenticatedUserSchema.Type,
		until: number,
	) => Effect.Effect<string, StripeError>;
}
