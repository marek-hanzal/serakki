import type { Migration } from "kysely/migration";
import { RoleMigration } from "../migration/0001-role";
import { RoleSeedMigration } from "../migration/0002-role-seed";
import { UserTermsMigration } from "../migration/0003-user-terms";
import { RateLimitMigration } from "../migration/0004-rate-limit";
import { StripeMigration } from "../migration/0005-stripe";

export const migrations = {
	"0001-role": RoleMigration,
	"0002-role-seed": RoleSeedMigration,
	"0003-user-terms": UserTermsMigration,
	"0004-rate-limit": RateLimitMigration,
	"0005-stripe": StripeMigration,
} satisfies Record<string, Migration>;
