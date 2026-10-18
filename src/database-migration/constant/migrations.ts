import type { Migration } from "kysely/migration";
import { UserTermsMigration } from "../migration/0001-user-terms";
import { RateLimitMigration } from "../migration/0002-rate-limit";
import { StripeMigration } from "../migration/0003-stripe";
import { StripeLicenseMigration } from "../migration/0004-stripe-license";

export const migrations = {
	"0001-user-terms": UserTermsMigration,
	"0002-rate-limit": RateLimitMigration,
	"0003-stripe": StripeMigration,
	"0004-stripe-license": StripeLicenseMigration,
} satisfies Record<string, Migration>;
