import type { Migration } from "kysely/migration";
import { TablesMigration } from "../migration/0000-tables";

export const migrations = {
	"0000-tables": TablesMigration,
} satisfies Record<string, Migration>;
