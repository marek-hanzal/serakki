import type { Migration } from "kysely/migration";
import { TablesMigration } from "../migration/0000-tables";
import { LicenseMigration } from "../migration/0001-license";
import { LicenseSeedMigration } from "../migration/0002-license-seed";

export const migrations = {
	"0000-tables": TablesMigration,
	"0001-license": LicenseMigration,
	"0002-license-seed": LicenseSeedMigration,
} satisfies Record<string, Migration>;
