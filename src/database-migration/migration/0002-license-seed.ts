import type { Migration } from "kysely/migration";

export const LicenseSeedMigration: Migration = {
	async up(db) {
		await db
			.insertInto("license")
			.values([
				{
					id: JSON.stringify("serakki"),
				},
				{
					id: JSON.stringify("serakki-mini"),
				},
				{
					id: JSON.stringify("studio"),
				},
			])
			.execute();
	},
};
