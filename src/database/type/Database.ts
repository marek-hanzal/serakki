import type { ColumnType } from "kysely";
import type { MailCategorySchema } from "~/mail-subscription/schema/MailCategorySchema";

/** Better Auth owns accounts and roles; application references stay UUIDs and Stripe Customers stay text. */
export interface Database {
	user_notice: {
		user: string;
		document: string;
		sha256: string;
		at: ColumnType<Date | null, null | undefined, Date>;
	};
	mail_subscription: {
		user: string;
		category: MailCategorySchema.Type;
		at: ColumnType<Date, Date | undefined, never>;
	};
	user_download: {
		user: string;
		url: string;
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
