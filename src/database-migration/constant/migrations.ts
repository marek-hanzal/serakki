import type { Migration } from "kysely/migration";
import { UserTermsMigration } from "../migration/0001-user-terms";
import { RateLimitMigration } from "../migration/0002-rate-limit";
import { StripeMigration } from "../migration/0003-stripe";
import { EntitlementMigration } from "../migration/0004-entitlement";
import { UserDownloadMigration } from "../migration/0005-user-download";

export const migrations = {
	"0001-user-terms": UserTermsMigration,
	"0002-rate-limit": RateLimitMigration,
	"0003-stripe": StripeMigration,
	"0004-entitlement": EntitlementMigration,
	"0005-user-download": UserDownloadMigration,
} satisfies Record<string, Migration>;
