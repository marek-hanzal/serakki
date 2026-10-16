import type { Migration } from "kysely/migration";
import { LicenseMigration } from "../migration/0001-license";
import { LicenseSeedMigration } from "../migration/0002-license-seed";
import { RoleMigration } from "../migration/0003-role";
import { RoleSeedMigration } from "../migration/0004-role-seed";
import { UserTermsMigration } from "../migration/0005-user-terms";
import { RateLimitMigration } from "../migration/0006-rate-limit";
import { StripeMigration } from "../migration/0007-stripe";

export const migrations = {
	"0001-license": LicenseMigration,
	"0002-license-seed": LicenseSeedMigration,
	"0003-role": RoleMigration,
	"0004-role-seed": RoleSeedMigration,
	"0005-user-terms": UserTermsMigration,
	"0006-rate-limit": RateLimitMigration,
	"0007-stripe": StripeMigration,
} satisfies Record<string, Migration>;
