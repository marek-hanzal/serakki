import type { Migration } from "kysely/migration";

export const StripeMigration: Migration = {
	async up(db) {
		await db.schema
			.createTable("stripe")
			.addColumn("user", "uuid", (column) => column.primaryKey())
			.addColumn("customer", "text", (column) => column.notNull().unique())
			.addForeignKeyConstraint(
				"stripe_[user]_fk",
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
