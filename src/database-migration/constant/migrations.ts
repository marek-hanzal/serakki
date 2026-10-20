import { type Migration } from "kysely/migration";
import { UserTermsMigration } from "~/database-migration/migration/UserTermsMigration";
import { RateLimitMigration } from "~/database-migration/migration/RateLimitMigration";
import { StripeMigration } from "~/database-migration/migration/StripeMigration";
import { EntitlementMigration } from "~/database-migration/migration/EntitlementMigration";
import { UserDownloadMigration } from "~/database-migration/migration/UserDownloadMigration";
export const migrations = {
	"0001-user-terms": UserTermsMigration,
	"0002-rate-limit": RateLimitMigration,
	"0003-stripe": StripeMigration,
	"0004-entitlement": EntitlementMigration,
	"0005-user-download": UserDownloadMigration,
} satisfies Record<string, Migration>;
