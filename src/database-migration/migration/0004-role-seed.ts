import type { Migration } from "kysely/migration";

export const RoleSeedMigration: Migration = {
	async up(db) {
		await db
			.insertInto("role")
			.values([
				{
					id: JSON.stringify("root"),
				},
				{
					id: JSON.stringify("user"),
				},
			])
			.execute();
	},
};
