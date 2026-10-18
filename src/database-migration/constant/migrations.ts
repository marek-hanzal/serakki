import type { Migration } from "kysely/migration";
import { UserTermsMigration } from "../migration/0001-user-terms";
import { RateLimitMigration } from "../migration/0002-rate-limit";
import { StripeMigration } from "../migration/0003-stripe";

export const migrations = {
	"0001-user-terms": UserTermsMigration,
	"0002-rate-limit": RateLimitMigration,
	"0003-stripe": StripeMigration,
} satisfies Record<string, Migration>;
