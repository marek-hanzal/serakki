import type { Migration } from "kysely/migration";
import { TablesMigration } from "../migration/0000-tables";
import { LicenseMigration } from "../migration/0001-license";
import { LicenseSeedMigration } from "../migration/0002-license-seed";
import { RoleMigration } from "../migration/0003-role";
import { RoleSeedMigration } from "../migration/0004-role-seed";

export const migrations = {
	"0000-tables": TablesMigration,
	"0001-license": LicenseMigration,
	"0002-license-seed": LicenseSeedMigration,
	"0003-role": RoleMigration,
	"0004-role-seed": RoleSeedMigration,
} satisfies Record<string, Migration>;
