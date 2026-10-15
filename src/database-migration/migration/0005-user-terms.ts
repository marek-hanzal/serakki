import type { Migration } from "kysely/migration";

export const UserTermsMigration: Migration = {
	async up(db) {
		await db.schema
			.createTable("user_terms")
			.addColumn("user", "uuid", (column) => column.notNull())
			.addColumn("version", "text", (column) => column.notNull())
			.addColumn("at", "timestamptz", (column) => column.notNull())
			.addPrimaryKeyConstraint("user_terms_[user-version]_pk", [
				"user",
				"version",
			])
			.addForeignKeyConstraint(
				"user_terms_[user]_fk",
				[
					"user",
				],
				"neon_auth.user",
				[
					"id",
				],
				(constraint) => constraint.onDelete("cascade"),
			)
			.execute();
	},
};
