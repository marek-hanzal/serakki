import type { ColumnType } from "kysely";

/** Application IDs preserve exact UTF-16 through JSON text; managed Auth references stay UUIDs. */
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
	license: {
		id: string;
	};
	user_license: {
		user: string;
		license: string;
		from: ColumnType<Date | null, Date | null | undefined, Date | null>;
		to: ColumnType<Date | null, Date | null | undefined, Date | null>;
	};
}
