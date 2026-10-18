import type { ColumnType, Generated } from "kysely";

/** Better Auth owns accounts and roles; application references stay UUIDs and Stripe Customers stay text. */
export interface Database {
	user_download: {
		id: Generated<string>;
		user: string;
		url: string;
		source: string;
		at: ColumnType<Date, Date | undefined, never>;
	};
	stripe: {
		user: string;
		customer: string;
	};
	product: {
		user: string;
		customer: string;
		id: string;
		code: string;
	};
	entitlement: {
		user: string;
		customer: string;
		product: string;
		feature: string;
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
