import type { ColumnType, GeneratedAlways } from "kysely";
import type { LicenseStateSchema } from "~/stripe/schema/LicenseStateSchema";

/** Better Auth owns accounts and roles; application references stay UUIDs and Stripe Customers stay text. */
export interface Database {
	stripe: {
		user: string;
		customer: string;
	};
	stripe_license: {
		customer: string;
		product: string;
		license: string;
		at: GeneratedAlways<Date>;
		state: LicenseStateSchema.Type;
	};
	rate_limit: {
		user: string;
		expiresAt: ColumnType<Date, Date, Date>;
		requests: number;
	};
	user_terms: {
		user: string;
		at: ColumnType<Date, Date, never>;
	};
}
