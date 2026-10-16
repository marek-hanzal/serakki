import type { ColumnType } from "kysely";

/** Role IDs preserve exact UTF-16 as JSON text; Auth references stay UUIDs and Stripe Customer IDs stay text. */
export interface Database {
	stripe: {
		user: string;
		customer: string;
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
	role: {
		id: string;
	};
	user_role: {
		user: string;
		role: string;
	};
}
